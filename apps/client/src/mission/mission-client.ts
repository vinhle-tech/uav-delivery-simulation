export type Point={lat:number;lon:number;altitudeM:number};
export type DeliveryPoint={id:string;name:string;latitude:number;longitude:number};
export type Snapshot={droneId:string;missionId:string;orderId:string;position:Point;flightState:string;batteryPct:number;speedMps:number;simTimeSec:number;distanceTravelledM:number;cargoOnBoard:boolean;events:string[]};
export type Config={home:Point;delivery:Point;waypoints:{id:string;position:Point}[]};
export type RuntimeKind='SOFTWARE'|'HARDWARE';
export type Drone={id:string;status:string;battery_pct:number|string;max_payload_kg:number|string;station_id:string;latitude:number|string;longitude:number|string;runtime_kind:RuntimeKind|null;runtime_enabled:boolean};
export type Incident={id:string;drone_id:string;mission_id:string|null;incident_type:string;severity:string};
export type Order={id:string;delivery_point_id:string;weight_kg:number|string;status:string};
export type Mission={id:string;drone_id:string;order_id:string;status:string};
export type Execution={mission_id:string;drone_id:string;order_id:string;delivery_point_id?:string;mission_status:string;order_status:string;drone_status:string;revision:number;execution_status:string|null;fault_code:string|null;config:Config|null;snapshot:Snapshot|null};
export type Device={status:string;brokerReady:boolean;hardwareFault:string|null;missionId:string|null;openedForHandover:boolean;telemetry:{schemaVersion:number;deviceMode:string;imuReady:boolean;batterySimPct:number;cargoLock:string;motorPwm:number[];seq:number}|null};
export type Command='START'|'PAUSE'|'RESUME'|'RETURN_HOME'|'UNLOCK'|'LOCK'|'CONFIRM_HANDOVER';
export const active=(m:Mission)=>['READY','IN_PROGRESS','PAUSED','RETURNING','INTERRUPTED'].includes(m.status);
export function chooseMission(ms:Mission[],droneId:string){return ms.find(m=>m.drone_id===droneId&&active(m))??ms.find(m=>m.drone_id===droneId);}
export function readyDevice(d:Device|null){const t=d?.telemetry;return !!(d?.brokerReady&&d.status==='ONLINE'&&!d.hardwareFault&&!d.missionId&&t?.schemaVersion===2&&t.imuReady&&t.deviceMode==='IDLE'&&t.cargoLock==='LOCKED'&&t.batterySimPct>30&&t.motorPwm.every(v=>v===0));}
export function commands(e:Execution|undefined,d:Device|null,runtime:RuntimeKind|null):Command[]{
 if(!e||!runtime||e.drone_status==='CHARGING')return [];
 const hw=runtime==='HARDWARE';
 if(!e.execution_status&&e.mission_status==='READY'&&e.drone_status==='RESERVED'&&e.order_status==='ASSIGNED')return !hw||readyDevice(d)?['START']:[];
 if(e.execution_status!=='ACTIVE'||!e.snapshot)return [];
 if(hw&&(!d?.brokerReady||d.status!=='ONLINE'||d.hardwareFault||d.missionId!==e.mission_id||!d.telemetry?.imuReady||d.telemetry.batterySimPct<=30))return [];
 switch(e.snapshot.flightState){
 case 'EN_ROUTE':return ['PAUSE','RETURN_HOME'];
 case 'PAUSED':return ['RESUME','RETURN_HOME'];
 case 'WAITING_FOR_HANDOVER':return hw?d?.telemetry?.cargoLock==='LOCKED'?['UNLOCK','RETURN_HOME','CONFIRM_HANDOVER']:['LOCK']:['CONFIRM_HANDOVER','RETURN_HOME'];
 default:return [];
 }
}
export function canConfirmSuccess(e:Execution|undefined,d:Device|null,runtime:RuntimeKind|null){return commands(e,d,runtime).includes('CONFIRM_HANDOVER')&&(runtime!=='HARDWARE'||!!d?.openedForHandover);}
export function envelope(command:Command,revision:number,id:string,success?:boolean){if(!Number.isInteger(revision)||revision<0||!id||((command==='CONFIRM_HANDOVER')!==(typeof success==='boolean')))throw Error('Lệnh không hợp lệ');return {commandId:id,command,expectedRevision:revision,...(command==='CONFIRM_HANDOVER'?{success}:{})};}
export async function json<T>(fetcher:(url:string,init?:RequestInit)=>Promise<Response>,path:string,init?:RequestInit):Promise<T>{const r=await fetcher(path,init);const b=await r.json();if(!r.ok||b?.ok===false)throw Error(`${r.status}: ${b?.error?.code??b?.code??''} ${b?.error?.message??b?.reason??'Yêu cầu bị từ chối'}`);return b as T;}
