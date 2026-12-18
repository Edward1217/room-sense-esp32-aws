import {primary,demo,prefix,simulate,registry,storeKey} from "./fleet.js";
export const device="ESP32-Environment-01";
export let root="https://example.invalid";
export function setApi(url){root=url.replace(/\/$/,"")}
const validFor=device=>r=>r?.deviceId===device && Number.isFinite(Date.parse(r.timestamp))
 && Number.isFinite(r.temperature) && Number.isFinite(r.humidity);
export async function read(path,token,signal,device=primary){
  const valid=validFor(device);
  if(demo(device)){const data=simulate(device,path);return data.items??data}
  if(!token) throw Error("Sign in again");
  const res=await fetch(root+prefix(device)+path,{headers:{Authorization:"Bearer "+token},signal,redirect:"error"});
  if(!res.ok) throw Error(({401:"401 Sign in again",403:"403 Check JWT authorization and openid scope",404:"404 Data or route not found"})[res.status] || "HTTP "+res.status);
  const d=await res.json();
  if(path==="/alarm-history" && Array.isArray(d?.items))return d.items;
  if(path==="/latest" && valid(d)) return d;
  if(d?.deviceId===device && d.hours===Number(path.split("=")[1])){
    if(path.startsWith("/history") && Array.isArray(d.items) && d.items.every(valid))
      return d.items.map(r=>({...r,t:Date.parse(r.timestamp)})).sort((a,b)=>a.t-b.t);
    if(path.startsWith("/statistics") && (d.count===0 || ["temperature","humidity"].every(k=>["min","max","avg"].every(m=>Number.isFinite(d[k]?.[m]))))) return d;
  }
  throw Error("Unexpected response format");
}
