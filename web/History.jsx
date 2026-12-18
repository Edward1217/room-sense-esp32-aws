import {primary,demo,prefix,simulate,registry,storeKey} from "./fleet.js";
import React,{useState} from "react";
import {root} from "./api.js";
import "./history.css";
const date=d=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-");
const offset=(s,n)=>{let d=new Date(s+"T00:00:00");d.setDate(d.getDate()+n);return d};
const time=t=>new Date(t).toLocaleString("zh-TW",{hour12:false});
const duration=n=>n==null?"—":Math.floor(n/3600)+"時 "+Math.floor(n%3600/60)+"分 "+n%60+"秒";
function download(rows,device){
  const csv=[["通知時間 UTC","事件","量測摘要","量測時間 UTC","配對秒數"],...rows.map(e=>[new Date(e.at).toISOString(),e.label,e.detail,e.sample,e.durationSeconds??""])]
    .map(r=>r.map(v=>'"'+String(v).replaceAll('"','""')+'"').join(",")).join("\r\n");
  const a=document.createElement("a");
  a.href=URL.createObjectURL(new Blob(["\uFEFF"+csv],{type:"text/csv;charset=utf-8"}));
  a.download="room-sense-"+device+"-"+date(new Date())+".csv";a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000);
}
export default function History({token,device=primary}){
  const today=date(new Date()),min=date(offset(today,-89));
  const [from,F]=useState(today),[to,T]=useState(today),[kind,K]=useState("全部"),
    [data,D]=useState(null),[busy,B]=useState(false),[error,E]=useState(""),[limit,L]=useState(12);
  const valid=from&&to&&from<=to&&to<=today&&from>=min&&date(offset(from,6))>=to;
  const rows=(data?.items||[]).filter(e=>kind==="全部"||e.kind===kind);
  const days=[];
  if(data)for(let d=offset(from,0);d<offset(to,1);d.setDate(d.getDate()+1)){
    const stamp=date(d);days.push([stamp,rows.filter(e=>e.action==="open"&&date(new Date(e.at))===stamp).length]);
  }
  function reset(){D(null);E("");L(12)}
  async function load(metric){
    const end=metric?data.end:Math.min(Date.now(),+offset(to,1));
    const query=new URLSearchParams({from:+offset(from,0),to:end});
    if(metric)query.set("metric","availability");
    const c=new AbortController(),timer=setTimeout(()=>c.abort(),30000);
    B(true);E("");
    try{
      const r=demo(device)?{ok:true,json:()=>simulate(device,"/alarm-history?"+query)}:await fetch(root+prefix(device)+"/alarm-history?"+query,{headers:{Authorization:"Bearer "+token},signal:c.signal,cache:"no-store",redirect:"error"});
      if(!r.ok)throw Error(({401:"請重新登入",403:"只有裝置擁有者可查詢",404:"請確認已部署 Lab 24",413:"資料量過大，請縮短日期範圍"})[r.status]||"查詢失敗 HTTP "+r.status);
      const result=await r.json();
      if(metric)D({...data,percent:result.percent});
      else {D({items:result.items,end});L(12)}
    }catch(e){if(!metric)D(null);E(e.name==="AbortError"?"查詢逾時，請縮短範圍":e.message)}
    finally{clearTimeout(timer);B(false)}
  }
  return <section className="events">
    <div className="flex"><h2>警報事件紀錄</h2><button className="export" disabled={!rows.length||busy} onClick={()=>download(rows,device)}>匯出 CSV ↓</button></div>
    <p>最近 90 天內，每次最多 7 天。依瀏覽器當地時間查詢部署後的通知。</p>
    <div className="filters">
      <label>開始日期<input type="date" value={from} min={min} max={today} disabled={busy} onChange={e=>{reset();F(e.target.value)}}/></label>
      <label>結束日期<input type="date" value={to} min={from||min} max={today} disabled={busy} onChange={e=>{reset();T(e.target.value)}}/></label>
      <label>事件類型<select value={kind} onChange={e=>{K(e.target.value);L(12)}}>{["全部","設備連線","高溫","低溫","高濕度","低濕度"].map(k=><option key={k}>{k}</option>)}</select></label>
      <button className="reload" disabled={busy||!valid} onClick={()=>load(false)}>{busy?"查詢中…":"查詢紀錄"}</button>
    </div>
    {!valid&&<p role="alert">請選擇最近 90 天內、連續 1 至 7 天的日期。</p>}
    {error&&<p role="alert">{error}</p>}
    {data&&<>
      <div className="summary24">
        <div>新警報<b>{rows.filter(e=>e.action==="open").length} 次</b></div>
        <div>恢復通知<b>{rows.filter(e=>e.action==="close").length} 次</b></div>
        <div>設備在線率（估算）{data.percent===undefined?<button disabled={busy} onClick={()=>load(true)}>計算在線率</button>:<b>{data.percent===null?"無量測資料":data.percent+"%"}</b>}</div>
      </div>
      <p>截至 {time(data.end)}。在線率依每筆量測後 180 秒的涵蓋時間估算，與類型篩選無關。</p>
      <div className="days24">每日新警報 {days.map(([day,n])=><span key={day}>{day.slice(5)}　<strong>{n}</strong></span>)}</div>
      {rows.length===0?<p role="status">這段期間沒有符合條件的通知。</p>:<>
        <div className="entry24 titles"><span>通知時間</span><span>事件</span><span>量測摘要</span><span>異常持續時間</span></div>
        {rows.slice(0,limit).map((e,i)=><div className="entry24" key={i}><span>{time(e.at)}</span>
          <span><strong className={e.action}>{e.label}</strong></span><span>{e.detail||"—"}</span>
          <span>{duration(e.durationSeconds)}</span></div>)}
        <p>共 {rows.length} 筆。持續時間只在本次查詢內能配對的恢復通知上顯示，依兩封通知發佈時間計算。</p>
        {limit<rows.length&&<button onClick={()=>L(limit+12)}>顯示更多 ↓</button>}
      </>}
    </>}
  </section>
}
