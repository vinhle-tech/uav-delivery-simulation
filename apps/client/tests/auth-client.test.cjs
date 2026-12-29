const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createAuthClient}=require('../src/auth/session.ts');
const {BACKEND_UNAVAILABLE}=require('../src/http.ts');
const user={id:'user-01',email:'operator@example.invalid',fullName:'Demo Operator',role:'OPERATOR'};
const session=(n)=>({user,accessToken:'access-'+n,refreshToken:'refresh-'+n,expiresIn:900});
const json=(value,status=200)=>new Response(JSON.stringify(value),{status,headers:{'Content-Type':'application/json'}});
function fixture(handler){
 const calls=[];
 const client=createAuthClient(async(url,init)=>{
  const p=new URL(url).pathname;calls.push({p,init});
  if(p==='/api/auth/login')return json(session(1));
  return handler(p,init);
 });
 return {client,calls};
}
test('login and bearer header',async()=>{
 const {client}=fixture((p,i)=>{assert.equal(p,'/api/drones');assert.equal(i.headers.get('Authorization'),'Bearer access-1');return json([]);});
 await client.login(user.email,'demo');assert.equal(client.getSnapshot().session.user.role,'OPERATOR');assert.equal((await client.authFetch('/api/drones')).status,200);
});
test('wrong password does not create session',async()=>{
 const client=createAuthClient(async()=>json({error:{message:'Sai mật khẩu'}},401));await assert.rejects(client.login(user.email,'bad'),/Sai mật khẩu/);assert.equal(client.getSnapshot().session,null);assert.equal(client.getSnapshot().busy,false);
});
test('parallel 401 responses rotate only once and retry with new token',async()=>{
 let rotations=0;const {client}=fixture(async(p,i)=>{if(p==='/api/auth/refresh'){rotations++;assert.equal(JSON.parse(i.body).refreshToken,'refresh-1');await new Promise(r=>setTimeout(r,15));return json(session(2));}return json({},i.headers.get('Authorization')==='Bearer access-1'?401:200);});
 await client.login(user.email,'demo');const results=await Promise.all([client.authFetch('/api/drones'),client.authFetch('/api/orders')]);assert.deepEqual(results.map(r=>r.status),[200,200]);assert.equal(rotations,1);assert.equal(client.getSnapshot().session.refreshToken,'refresh-2');
});
test('revoked session clears authentication',async()=>{
 const {client}=fixture((p)=>json({},401));await client.login(user.email,'demo');await assert.rejects(client.authFetch('/api/drones'));assert.equal(client.getSnapshot().session,null);
});
test('403 and network failures never retry command',async()=>{
 let count=0;const {client}=fixture(()=>{count++;if(count===1)return new Response(null,{status:403});throw new TypeError('Failed to fetch');});await client.login(user.email,'demo');assert.equal((await client.authFetch('/api/devices/uav-01/flight',{method:'POST',body:'{}'})).status,403);await assert.rejects(client.authFetch('/api/devices/uav-01/flight',{method:'POST',body:'{}'}),{message:BACKEND_UNAVAILABLE});assert.equal(count,2);
});
test('empty 503 during refresh preserves the session for recovery',async()=>{
 let updates=0;
 const {client}=fixture((p)=>{assert.equal(p,'/api/auth/refresh');return ++updates===1?new Response(null,{status:503}):json(session(2));});
 await client.login(user.email,'demo');
 await assert.rejects(client.refresh(),{status:503,message:BACKEND_UNAVAILABLE});
 assert.deepEqual(client.getSnapshot().session,session(1));
 assert.deepEqual(await client.refresh(),session(2));
});
test('logout revokes latest refresh token and clears session',async()=>{
 const {client}=fixture((p,i)=>{if(p==='/api/auth/refresh')return json(session(2));assert.equal(p,'/api/auth/logout');assert.equal(JSON.parse(i.body).refreshToken,'refresh-2');return new Response(null,{status:204});});await client.login(user.email,'demo');await client.refresh();await client.logout();assert.equal(client.getSnapshot().session,null);await assert.rejects(client.authFetch('/api/drones'));
});
test('failed logout keeps session for retry',async()=>{
 const {client}=fixture(()=>{throw Error('network');});await client.login(user.email,'demo');await assert.rejects(client.logout());assert.ok(client.getSnapshot().session);assert.equal(client.getSnapshot().busy,false);
});
test('token never sent to external origin',async()=>{
 const {client,calls}=fixture(()=>{throw Error('unexpected');});await client.login(user.email,'demo');await assert.rejects(client.authFetch('https://example.com/api/drones'));assert.equal(calls.length,1);
});
test('remembered browser session keeps refresh token in the cookie path and retries restoration after outage',async()=>{
 const origin='https://app.example.invalid';
 const calls=[], metadata=new Map();
 const browserResult={user,accessToken:'access-web',expiresIn:900,sessionExpiresAt:'2099-01-01T00:00:00Z',sessionId:'browser-session'};
 const settings={browserOrigin:origin,storage:()=>({
   getItem:k=>metadata.get(k)??null,setItem:(k,v)=>metadata.set(k,v),removeItem:k=>metadata.delete(k),
 })};
 let offline=false,loggedOut=false;
 const request=async(url,i)=>{
   calls.push({url,body:JSON.parse(i.body),credentials:i.credentials,guard:i.headers['X-UAV-Session']});
   if(offline)throw new TypeError('network down');
   if(url.endsWith('/logout')){loggedOut=true;return new Response(null,{status:204});}
   return loggedOut?json({},401):json(browserResult);
 };
 await createAuthClient(request,settings).login(user.email,'demo',true);
 assert.deepEqual(calls[0],{url:origin+'/api/auth/browser/login',body:{email:user.email,password:'demo'},credentials:'same-origin',guard:'1'});
 const reloaded=createAuthClient(request,settings);
 offline=true;
 await reloaded.restore();
 assert.equal(reloaded.getSnapshot().restoring,'retry');
 offline=false;
 await reloaded.restore();
 assert.equal(calls[1].body.requestId,calls[2].body.requestId);
 assert.equal(reloaded.getSnapshot().session.refreshToken,undefined);
 await reloaded.logout();
 assert.equal(metadata.size,0);
 const afterLogout=createAuthClient(request,settings);
 await afterLogout.restore();
 assert.equal(afterLogout.getSnapshot().session,null);
});

test('native remembered session writes only the rotating refresh credential to the vault',async()=>{
 let value=null;
 const settings={native:true,vault:()=>({
   read:async()=>value,write:async next=>{value=next;},clear:async()=>{value=null;},
 })};
 const expiry='2099-01-01T00:00:00Z';
 const request=async(url,i)=>{
   if(url.endsWith('/logout'))return new Response(null,{status:204});
   if(url.endsWith('/refresh')){
     assert.equal(JSON.parse(i.body).refreshToken,'refresh-1');
     return json({...session(2),sessionExpiresAt:expiry});
   }
   return json({...session(1),sessionExpiresAt:expiry});
 };
 await createAuthClient(request,settings).login(user.email,'demo',true);
 assert.match(value,/refresh-1/);
 assert.doesNotMatch(value,/access-1|demo/);
 const reopened=createAuthClient(request,settings);
 await reopened.restore();
 assert.equal(reopened.getSnapshot().session.accessToken,'access-2');
 assert.match(value,/refresh-2/);
 await reopened.logout();
 assert.equal(value,null);
});
