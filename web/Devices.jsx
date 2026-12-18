import React,{useState} from "react";
import {primary,physical,demo} from "./fleet.js";
import {read} from "./api.js";
function Device({item,select,save,token,cycle,useData,now,active}){
 const {id,name}=item;
 const {data:r,error}=useData("/latest",token,cycle,id);
 const [value,edit]=useState(name);
 const age=now-Date.parse(r?.timestamp);
 const status=error?"無法讀取":!r?"讀取中":age>180000?"離線":age< -60000?"時間異常":"在線";
 return <section className={"unit"+(active?" selected":"")}>
  <div className="flex"><span className="eyebrow">{id}</span><small className={status==="在線"?"live":""}>{status}</small></div>
  <h2>{name} <span>{demo(id)?"模擬":"實機"}</span></h2>
  <div className="meter">{r?r.temperature.toFixed(1)+" °C　"+r.humidity.toFixed(1)+" %":"—"}</div>
  <p>{error|| (r?"最後量測 "+new Date(r.timestamp).toLocaleString("zh-TW",{hour12:false}):"等待量測")}</p>
  <form className="flex" onSubmit={e=>{e.preventDefault();if(save(id,value))edit(value.trim())}}>
    <input aria-label={id+" 名稱"} maxLength={18} value={value} onChange={e=>edit(e.target.value)}/>
    <button disabled={!value.trim()||name===value.trim()}>改名</button>
  </form>
  <button className="reload" onClick={()=>select(id)}>查看監測 →</button>
 </section>
}
export default function Devices({list,save,select,current,token,preview,...props}){
 const [num,N]=useState("02"),[name,M]=useState(""),[msg,S]=useState(""),[busy,B]=useState(false);
 async function add(e){
  e.preventDefault();const id="ESP32-Environment-"+num;
  if(list.some(d=>d.id===id))return S("設備已在清單內");
  B(true);S("確認設備資料中…");
  try{
   await read("/latest",token,AbortSignal.timeout(15000),id);
   if(save(id,name)){S("已加入 "+id);M("")}else S("");
  }catch{S("找不到可讀取的量測。請確認設備編號、登入狀態、Lab 26 範本及首次上傳。")}
  finally{B(false)}
 }
 return <>
  <p>此瀏覽器共 {list.length} 台，含 {list.filter(d=>demo(d.id)).length} 台模擬設備。名稱和清單依登入帳號保存在本機。</p>
  <div className="units">{list.map(item=><Device key={item.id} {...{item,save,select,token,...props}} active={item.id===current}/>)}</div>
  {!preview&&<section className="join"><h2>加入實體設備</h2><p>先部署對應編號的 Lab 26 範本，並讓設備上傳第一筆量測。</p>
  <form onSubmit={add}><select aria-label="實機編號" value={num} onChange={e=>N(e.target.value)}>{Array.from({length:8},(_,i)=><option key={i} value={"0"+(i+2)}>ESP32-Environment-0{i+2}</option>)}</select>
  <input maxLength={18} aria-label="新設備名稱" placeholder="設備名稱" value={name} onChange={e=>M(e.target.value)}/><button className="reload" disabled={busy||!name.trim()}>驗證並加入</button></form><p role="status">{msg}</p></section>}
 </>
}
