import {primary,demo,prefix,simulate,registry,storeKey} from "./fleet.js";
import React,{useState} from "react";
import {root} from "./api.js";
import "./history.css";
const date=d=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-");
const offset=(s,n)=>{let d=new Date(s+"T00:00:00");d.setDate(d.getDate()+n);return d};
const time=t=>new Date(t).toLocaleString("en-US",{hour12:false});
const duration=n=>n==null?"—":Math.floor(n/3600)+"h "+Math.floor(n%3600/60)+"min "+n%60+"s";
function download(rows,device){
  const csv=[["Notification time UTC","Event","Reading summary","Sample time UTC","Duration (seconds)"],...rows.map(e=>[new Date(e.at).toISOString(),e.label,e.detail,e.sample,e.durationSeconds??""])]
    .map(r=>r.map(v=>'"'+String(v).replaceAll('"','""')+'"').join(",")).join("\r\n");
  const a=document.createElement("a");
  a.href=URL.createObjectURL(new Blob(["\uFEFF"+csv],{type:"text/csv;charset=utf-8"}));
  a.download="room-sense-"+device+"-"+date(new Date())+".csv";a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000);
}
export default function History({token,device=primary}){
  const today=date(new Date()),min=date(offset(today,-89));
  const [from,F]=useState(today),[to,T]=useState(today),[kind,K]=useState("All events"),
    [data,D]=useState(null),[busy,B]=useState(false),[error,E]=useState(""),[limit,L]=useState(12);
  const valid=from&&to&&from<=to&&to<=today&&from>=min&&date(offset(from,6))>=to;
  const rows=(data?.items||[]).filter(e=>kind==="All events"||e.kind===kind);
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
      if(!r.ok)throw Error(({401:"Sign in again",403:"Only the device owner can view events",404:"Check the deployment of Lab 24",413:"Too many results. Shorten the date range."})[r.status]||"Query failed HTTP "+r.status);
      const result=await r.json();
      if(metric)D({...data,percent:result.percent});
      else {D({items:result.items,end});L(12)}
    }catch(e){if(!metric)D(null);E(e.name==="AbortError"?"Query timed out. Shorten the date range.":e.message)}
    finally{clearTimeout(timer);B(false)}
  }
  return <section className="events">
    <div className="flex"><h2>Alert history</h2><button className="export" disabled={!rows.length||busy} onClick={()=>download(rows,device)}>Export CSV ↓</button></div>
    <p>Last 90 days, up to 7 days per query. Dates use local time. History starts at deployment.</p>
    <div className="filters">
      <label>Start date<input type="date" value={from} min={min} max={today} disabled={busy} onChange={e=>{reset();F(e.target.value)}}/></label>
      <label>End date<input type="date" value={to} min={from||min} max={today} disabled={busy} onChange={e=>{reset();T(e.target.value)}}/></label>
      <label>Event type<select value={kind} onChange={e=>{K(e.target.value);L(12)}}>{["All events","Connectivity","High temperature","Low temperature","High humidity","Low humidity"].map(k=><option key={k}>{k}</option>)}</select></label>
      <button className="reload" disabled={busy||!valid} onClick={()=>load(false)}>{busy?"Searching…":"Search"}</button>
    </div>
    {!valid&&<p role="alert">Choose a range within the last 90 days, from 1 to 7 days.</p>}
    {error&&<p role="alert">{error}</p>}
    {data&&<>
      <div className="summary24">
        <div>New alerts<b>{rows.filter(e=>e.action==="open").length} </b></div>
        <div>Recoveries<b>{rows.filter(e=>e.action==="close").length} </b></div>
        <div>Estimated uptime{data.percent===undefined?<button disabled={busy} onClick={()=>load(true)}>Estimate uptime</button>:<b>{data.percent===null?"No readings":data.percent+"%"}</b>}</div>
      </div>
      <p>As of {time(data.end)}. Uptime uses the 180 seconds after each sample and ignores event filters.</p>
      <div className="days24">New alerts by day {days.map(([day,n])=><span key={day}>{day.slice(5)} <strong>{n}</strong></span>)}</div>
      {rows.length===0?<p role="status">No matching notifications in this period.</p>:<>
        <div className="entry24 titles"><span>Notification time</span><span>Event</span><span>Reading summary</span><span>Duration</span></div>
        {rows.slice(0,limit).map((e,i)=><div className="entry24" key={i}><span>{time(e.at)}</span>
          <span><strong className={e.action}>{e.label}</strong></span><span>{e.detail||"—"}</span>
          <span>{duration(e.durationSeconds)}</span></div>)}
        <p>Total {rows.length} events. Duration runs from alert to recovery and appears only for pairs in this query.</p>
        {limit<rows.length&&<button onClick={()=>L(limit+12)}>Show more ↓</button>}
      </>}
    </>}
  </section>
}
