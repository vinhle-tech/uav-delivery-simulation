import { readJson, requestHttp } from '../http.ts';

export type User = {id:string;email:string;fullName:string;role:'ADMIN'|'OPERATOR'};
export type Session = {user:User;accessToken:string;refreshToken?:string;expiresIn:number;sessionExpiresAt?:string;sessionId?:string};
export type AuthState = {session:Session|null;busy:boolean;notice:string;restoring:'loading'|'retry'|'done'};
type SessionVault = {read:()=>Promise<string|null>;write:(value:string)=>Promise<void>;clear:()=>Promise<void>};
type SessionMode = 'memory'|'browser'|'native';
declare global {
  interface Window {
    uavDesktop?: Readonly<{ backendOrigin: string }>;
    uavNativeSession?: Readonly<SessionVault>;
  }
}
declare const __UAV_MOBILE_BACKEND__: string | undefined;
declare const __UAV_WEB_BACKEND__: string | undefined;
const mobileBackend = typeof __UAV_MOBILE_BACKEND__ === 'undefined' ? undefined : __UAV_MOBILE_BACKEND__;
const webBackend = typeof __UAV_WEB_BACKEND__ === 'undefined' ? undefined : __UAV_WEB_BACKEND__;
export const BASE=webBackend ?? mobileBackend ?? (typeof window==='undefined' ? undefined : window.uavDesktop?.backendOrigin)
  ?? 'http://127.0.0.1:3000';
export function errorMessage(body:unknown):string {
  if(body && typeof body==='object' && 'error' in body){
    const e=body.error;
    if(typeof e==='string')return e;
    if(e && typeof e==='object' && 'message' in e && typeof e.message==='string')return e.message;
  }
  return 'Yêu cầu không thành công.';
}
function parseSession(body:unknown,mode:SessionMode):Session {
  const s=body as Session;
  if(!s||typeof s.accessToken!=='string'||!s.accessToken||!s.user||!['ADMIN','OPERATOR'].includes(s.user.role)||typeof s.user.id!=='string'||typeof s.user.email!=='string'||typeof s.user.fullName!=='string'||!Number.isFinite(s.expiresIn)||s.expiresIn<=0||
      (mode!=='browser'&&(typeof s.refreshToken!=='string'||!s.refreshToken))||
      (mode==='browser'&&s.refreshToken!==undefined)||
      (mode!=='memory'&&(!s.sessionExpiresAt||!Number.isFinite(Date.parse(s.sessionExpiresAt)))))throw Error('Phản hồi xác thực không hợp lệ.');
  return s;
}
interface Persistence {
  browserOrigin?: string;
  native?: boolean;
  vault?: ()=>SessionVault|undefined;
  storage?: ()=>Pick<Storage,'getItem'|'setItem'|'removeItem'>|undefined;
  exclusive?<T>(fn:()=>Promise<T>):Promise<T>;
}
function defaultPersistence():Persistence {
  if(typeof window==='undefined')return {};
  const native=Boolean(window.uavDesktop||mobileBackend);
  return {
    browserOrigin:native?undefined:window.location.origin,
    native,
    vault:()=>window.uavNativeSession,
    storage:()=>window.localStorage,
    exclusive:async fn=>navigator.locks?await navigator.locks.request('uav-remembered-session',fn):await fn(),
  };
}
const ended='Phiên đã hết hạn hoặc bị thu hồi. Vui lòng đăng nhập lại.';
const storageError='Không thể khôi phục phiên. Hãy kiểm tra kết nối rồi thử lại.';

export function createAuthClient(request:typeof fetch=(...args)=>fetch(...args),persistence=defaultPersistence()) {
  const durableMode=persistence.browserOrigin?'browser':persistence.native?'native':null;
  const attemptKey='uav.refresh-request-id.v1';
  let state:AuthState={session:null,busy:false,notice:'',restoring:durableMode?'loading':'done'};
  let mode:SessionMode='memory';
  let epoch=0, expiresAt=0;
  let pending:Promise<Session>|null=null;
  let restoring:Promise<void>|null=null;
  let attemptInMemory:string|undefined;
  const listeners=new Set<()=>void>();
  const set=(next:Partial<AuthState>)=>{state={...state,...next};listeners.forEach(fn=>fn());};
  const exclusive=<T>(fn:()=>Promise<T>)=>persistence.exclusive?persistence.exclusive(fn):fn();
  function currentAttempt(create:boolean){
    try{
      const shelf=persistence.storage?.();
      if(shelf){
        const existing=shelf.getItem(attemptKey);
        if(existing)return existing;
        if(create){const id=crypto.randomUUID();shelf.setItem(attemptKey,id);return id;}
        return undefined;
      }
    }catch{/* Storage is optional for an in-process retry. */}
    return create?(attemptInMemory??=crypto.randomUUID()):attemptInMemory;
  }
  function clearAttempt(){
    attemptInMemory=undefined;
    try{persistence.storage?.()?.removeItem(attemptKey);}catch{/* Optional retry metadata. */}
  }
  function clear(notice:string){
    epoch++;
    expiresAt=0;
    mode='memory';
    set({session:null,busy:false,notice,restoring:'done'});
  }
  async function post(path:string,body:object,target:SessionMode='memory'){
    const browser=target==='browser';
    const url=browser?persistence.browserOrigin+'/api/auth/browser/'+path:BASE+'/api/auth/'+path;
    return requestHttp(request,url,{method:'POST',headers:{
      'Content-Type':'application/json',...(browser?{'X-UAV-Session':'1'}:{}),
    },...(browser?{credentials:'same-origin'}:{}),body:JSON.stringify(body),cache:'no-store',redirect:'error',signal:AbortSignal.timeout(10000)});
  }
  function requireVault(){
    const vault=persistence.vault?.();
    if(!vault)throw Error('Kho phiên bảo mật không khả dụng.');
    return vault;
  }
  function accept(s:Session,nextMode:SessionMode){
    mode=nextMode;
    expiresAt=Date.now()+s.expiresIn*1000;
    set({session:s,restoring:'done',notice:''});
  }
  async function storeNative(s:Session){
    await requireVault().write(JSON.stringify({origin:BASE,refreshToken:s.refreshToken,expiresAt:s.sessionExpiresAt}));
  }
  async function discard(target:SessionMode,notice:string){
    clearAttempt();
    if(target==='native')await requireVault().clear();
    clear(notice);
  }
  async function login(email:string,password:string,remember=false){
    if(state.busy||state.session)throw Error('Đang có phiên hoặc yêu cầu xác thực.');
    const target=remember?durableMode:'memory';
    if(!target)throw Error('Phiên ghi nhớ không khả dụng trên thiết bị này.');
    if(target==='native')requireVault();
    set({busy:true,notice:''});
    try{
      await exclusive(async()=>{
        const s=parseSession(await readJson(await post('login',{email,password},target)),target);
        clearAttempt();
        if(target==='native'){
          try{await storeNative(s);}
          catch(error){
            await post('logout',{refreshToken:s.refreshToken}).catch(()=>{});
            throw error;
          }
        }else if(target==='memory'&&durableMode==='native')await persistence.vault?.()?.clear();
        epoch++;
        accept(s,target);
      });
    }
    finally{set({busy:false});}
  }
  async function rotate(target:SessionMode,token?:string){
    const requestId=target==='memory'?undefined:currentAttempt(true);
    const response=await post('refresh',{refreshToken:token,requestId},target);
    if(response.status===400||response.status===401){
      await discard(target,ended);
      return null;
    }
    const next=parseSession(await readJson(response),target);
    if(target==='native')await storeNative(next);
    clearAttempt();
    return next;
  }
  function restore():Promise<void>{
    if(restoring)return restoring;
    if(!durableMode||state.restoring==='done'||state.session||state.busy)return Promise.resolve();
    set({restoring:'loading',notice:''});
    const target=durableMode;
    restoring=exclusive(async()=>{
      let savedToken:string|undefined;
      if(target==='native'){
        const vault=persistence.vault?.();
        const record=await vault?.read();
        if(!record){set({restoring:'done'});return;}
        const saved=JSON.parse(record) as {origin?:string;refreshToken?:string;expiresAt?:string};
        if(saved.origin!==BASE||!saved.refreshToken||!(Date.parse(saved.expiresAt??'')>Date.now())){
          await discard(target,ended);
          return;
        }
        savedToken=saved.refreshToken;
      }
      const next=await rotate(target,savedToken);
      if(next){epoch++;accept(next,target);}
      else if(target==='browser')set({notice:''});
    }).catch(()=>{set({restoring:'retry',notice:storageError});}).finally(()=>{restoring=null;});
    return restoring;
  }
  function refresh():Promise<Session>{
    if(pending)return pending;
    const s=state.session, gen=epoch;
    if(!s||state.busy)return Promise.reject(Error('Cần đăng nhập.'));
    const target=mode;
    const operation=exclusive(async()=>{
      const next=await rotate(target,s.refreshToken);
      if(!next)throw Error(ended);
      if(epoch!==gen)throw Error('Phiên đã thay đổi.');
      if(target==='browser'&&next.sessionId!==s.sessionId){
        clear('Phiên trong trình duyệt đã thay đổi. Vui lòng tải lại trang.');
        throw Error('Phiên đã thay đổi.');
      }
      accept(next,target);
      return next;
    });
    pending=operation.finally(()=>{pending=null;});return pending;
  }
  async function authFetch(url:string,init:RequestInit={}):Promise<Response>{
    const target=new URL(url,BASE);
    if(target.origin!==BASE||!target.pathname.startsWith('/api/')||target.pathname.startsWith('/api/auth/'))throw Error('Địa chỉ API không hợp lệ.');
    let s=state.session;const gen=epoch;
    if(!s||state.busy)throw Error('Cần đăng nhập.');
    if(Date.now()>=expiresAt-30000)s=await refresh();
    const send=(token:string)=>{
      if(epoch!==gen||state.busy||!state.session)throw Error('Phiên đã thay đổi.');
      const headers=new Headers(init.headers);headers.set('Authorization','Bearer '+token);
      return requestHttp(request,target.href,{...init,headers,redirect:'error',cache:'no-store'});
    };
    let r=await send(s.accessToken);
    if(r.status!==401)return r;
    if(epoch!==gen||!state.session||state.busy)throw Error('Phiên đã thay đổi.');
    // A 401 is generated by the auth gate before command execution. Never retry on network errors or 403/5xx.
    const next=state.session.accessToken!==s.accessToken?state.session:await refresh();
    r=await send(next.accessToken);
    if(r.status===401&&epoch===gen&&state.session?.accessToken===next.accessToken)await discard(mode,ended);
    return r;
  }
  async function logout(){
    if(state.busy||!state.session)return;
    set({busy:true,notice:''});
    try{
      // Wait for any rotation before revoking the most recent token.
      if(pending)try{await pending;}catch{/* session may already be invalid */}
      const s=state.session;if(!s)return;
      const target=mode;
      await exclusive(async()=>{
        const r=await post('logout',{
          refreshToken:s.refreshToken,
          requestId:target==='memory'?undefined:currentAttempt(false),
          sessionId:target==='browser'?s.sessionId:undefined,
        },target);
        if(target==='browser'&&r.status===409){await discard(target,ended);return;}
        if(!r.ok)throw Error('Backend chưa xác nhận đăng xuất. Hãy thử lại.');
        await discard(target,'Đã đăng xuất.');
      });
    }catch(e){set({notice:'Chưa xác nhận đăng xuất với Backend. Kiểm tra kết nối và thử lại.'});throw e;}
    finally{set({busy:false});}
  }
  return {login,logout,restore,authFetch,refresh,subscribe:(fn:()=>void)=>{listeners.add(fn);return ()=>{listeners.delete(fn);};},getSnapshot:()=>state};
}
export const authClient=createAuthClient();
export const authFetch=authClient.authFetch;
