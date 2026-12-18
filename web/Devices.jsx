import React,{useState} from "react";
import {primary,physical,demo} from "./fleet.js";
import {read} from "./api.js";
function Device({item,select,save,token,cycle,useData,now,active}){
 const {id,name}=item;
 const {data:r,error}=useData("/latest",token,cycle,id);
 const [value,edit]=useState(name);
 const age=now-Date.parse(r?.timestamp);
 const status=error?"Unavailable":!r?"Loading":age>180000?"Offline":age< -60000?"Clock error":"Online";
 return <section className={"unit"+(active?" selected":"")}>
  <div className="flex"><span className="eyebrow">{id}</span><small className={status==="Online"?"live":""}>{status}</small></div>
  <h2>{name} <span>{demo(id)?"Demo":"Live"}</span></h2>
  <div className="meter">{r?r.temperature.toFixed(1)+" °C "+r.humidity.toFixed(1)+" %":"—"}</div>
  <p>{error|| (r?"Last reading "+new Date(r.timestamp).toLocaleString("en-US",{hour12:false}):"Waiting for a reading")}</p>
  <form className="flex" onSubmit={e=>{e.preventDefault();if(save(id,value))edit(value.trim())}}>
    <input aria-label={id+" Name"} maxLength={18} value={value} onChange={e=>edit(e.target.value)}/>
    <button disabled={!value.trim()||name===value.trim()}>Rename</button>
  </form>
  <button className="reload" onClick={()=>select(id)}>View dashboard →</button>
 </section>
}
export default function Devices({list,save,select,current,token,preview,...props}){
 const [num,N]=useState("02"),[name,M]=useState(""),[msg,S]=useState(""),[busy,B]=useState(false);
 async function add(e){
  e.preventDefault();const id="ESP32-Environment-"+num;
  if(list.some(d=>d.id===id))return S("Device already listed");
  B(true);S("Checking device…");
  try{
   await read("/latest",token,AbortSignal.timeout(15000),id);
   if(save(id,name)){S("Added "+id);M("")}else S("");
  }catch{S("No readings found. Check the device ID, sign-in, Lab 26 template and first upload.")}
  finally{B(false)}
 }
 return <>
  <p>This browser lists {list.length} devices, including {list.filter(d=>demo(d.id)).length} simulations. Names and devices are saved locally per account.</p>
  <div className="units">{list.map(item=><Device key={item.id} {...{item,save,select,token,...props}} active={item.id===current}/>)}</div>
  {!preview&&<section className="join"><h2>Add a physical device</h2><p>Deploy the matching Lab 26 template and upload a reading first.</p>
  <form onSubmit={add}><select aria-label="Device ID" value={num} onChange={e=>N(e.target.value)}>{Array.from({length:8},(_,i)=><option key={i} value={"0"+(i+2)}>ESP32-Environment-0{i+2}</option>)}</select>
  <input maxLength={18} aria-label="New device name" placeholder="Device name" value={name} onChange={e=>M(e.target.value)}/><button className="reload" disabled={busy||!name.trim()}>Verify and add</button></form><p role="status">{msg}</p></section>}
 </>
}
