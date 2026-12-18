import assert from "node:assert/strict";
import {read} from "./api.js";
import {primary,prefix,simulate,registry} from "./fleet.js";
const storage=()=>{const m=new Map();return {getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v)}};
global.localStorage=storage();global.sessionStorage=storage();
let calls=0;
global.fetch=async url=>{calls++;assert.ok(url.endsWith("/devices/02/latest"));return {ok:true,json:async()=>({deviceId:primary,timestamp:new Date().toISOString(),temperature:10,humidity:42})}};
assert.equal(registry("user").length,3);
for(let id of ["SIM-02","SIM-03"]){
 const r=await read("/latest","demo",null,id);
 assert.equal(r.deviceId,id);assert.equal(Date.now()-r.t>180000,id==="SIM-03");
 assert.ok((await read("/history?hours=7","demo",null,id)).every(x=>x.deviceId===id));
 assert.ok((await read("/alarm-history","demo",null,id)).length>=2);
}
simulate("SIM-02","/alarm-settings","a",{version:0,highTemp:28});
for(const [id,u,v] of [["SIM-02","a",28],["SIM-03","a",30],["SIM-02","b",30]])assert.equal(simulate(id,"/alarm-settings",u).settings.highTemp,v);
assert.equal(calls,0);
assert.throws(()=>prefix("SIM-02"));assert.equal(prefix(primary),"");
await assert.rejects(read("/latest","demo",null,"ESP32-Environment-02"),/Unexpected response format/);
assert.equal(calls,1);
console.log("PASS simulations, no AWS calls, separate profiles and devices, rejected mismatched reading");
