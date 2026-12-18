import Network from "./Network.jsx";
import {primary,demo,prefix,simulate,registry,storeKey} from "./fleet.js";
import Devices from "./Devices.jsx";
import History from "./History.jsx";
import Alarm from "./Alarm.jsx";
import React,{useState,useEffect} from "react";
import {device,read} from "./api.js";
import Chart from "./Chart.jsx";

const time=t=>new Date(t).toLocaleTimeString("en-GB",{hour12:false});
function useData(path,token,cycle,id){
  const [state,set]=useState({});
  useEffect(()=>{
    if(!path)return;let live=true;
    const abort=new AbortController();
    const timer=setTimeout(()=>abort.abort(),15000);
    set(s=>({path,data:s.path===path?s.data:null,pending:true}));
    read(path,token,abort.signal,id).then(data=>{
      if(live)set({data,path,end:Date.now()});
    }).catch(e=>{
      if(live)set({path,error:e.name==="AbortError"?"Connection timed out":e instanceof TypeError?"Connection failed. Check the network and CORS":e.message});
    }).finally(()=>clearTimeout(timer));
    return ()=>{live=false;abort.abort();clearTimeout(timer)};
  },[path,token,cycle,id]);
  return state.path===path?state:{pending:true};
}
function Art({wifi}){
  return <svg className="art" viewBox="0 0 160 130" aria-hidden="true">
    {Array.from({length:15},(_,i)=>wifi?
      <circle key={i} cx="134" cy="102" r={6+i*9}/>:
      <path key={i} d={'M -5 '+(150-i*3)+' C 75 '+(114-i*8)+' 68 '+(186-i*9)+' 113 '+(95-i*7)+' S 186 '+(79-i*7)+' 190 0'}/>)}
  </svg>
}
function Icon({type}){
  return <svg aria-hidden="true" width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeLinecap="round" strokeWidth="1.8"><path d={{
    temperature:"M9 14V5a3 3 0 0 1 6 0v9a5 5 0 1 1-6 0M12 10v8M18 6h2m-2 4h1",
    humidity:"M12 2C10 6 5 10 5 15a7 7 0 0 0 14 0c0-5-5-9-7-13ZM9 15q0 2 2 3",
    network:"M3 21v-4h3v4zM10 21V11h3v10zM17 21V4h3v17z",
    wifi:"M2 8Q12 0 22 8M5 12Q12 6 19 12M8.5 16Q12 13 15.5 16M12 20h.1",
    devices:"M3 3h18v7H3zM3 14h18v7H3zM6 6h2M6 17h2",
    overview:"M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z",
    trends:"M3 3v18h18M6 15l5-6 4 3 6-8",
    events:"M5 3h14v18H5zM9 8h6M9 12h6M9 16h4",
    settings:"M3 7h6m4 0h8M3 17h11m4 0h3M9 4v6h4V4zM14 14v6h4v-6z",
    account:"M16 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0M4 21a8 7 0 0 1 16 0",
    refresh:"M20 10a8 8 0 1 0-1 7M20 4v6h-6"
  }[type]}/></svg>
}
import {hour,localDay,shift,availability,summary} from "./metrics.js";
const pages={overview:"Overview",devices:"Devices",network:"Network",trends:"Trends",events:"Events",settings:"Alert settings",account:"Account"};
const zone=Intl.DateTimeFormat().resolvedOptions().timeZone;
function route(){
  const key=location.hash.slice(1);
  return Object.hasOwn(pages,key)?key:"overview";
}
function Plots({hist,hours}){
  const stats=summary(hist.data);
  return <>{hist.error&&<p role="alert">{hist.error}</p>}
    <div className="charts">{["temperature","humidity"].map(k=><Chart key={k+hist.path} field={k} hist={hist} stats={stats} hours={hours}/>)}</div></>
}
function Overview({device,name,owner,token,cycle,update,now}){
  const current=useData("/latest",token,cycle,device);
  const hist=useData("/history?hours=7",token,cycle,device);
  const events=useData("/alarm-history",token,cycle,device);
  const row=current.data,stamp=Date.parse(row?.timestamp),age=now-stamp;
  const status=!row?"Unknown":age < -60000?"Clock error":age>180000?"Offline":"Online";
  const waiting=[current,hist,events].some(s=>s.pending);
  const rows=events.data;
  const count=a=>rows?.filter(e=>e.action===a).length??"—";
  return <>
    <div className="flex title"><h1>{name} environment <small className={status==="Online"?"live":""}>● {status}</small></h1>
    <div className="controls"><Alarm device={device} owner={owner} token={token} cycle={cycle}/><button className="reload" disabled={waiting} onClick={()=>update(x=>x+1)}><Icon type="refresh"/>{waiting?"Refreshing":"Refresh"}</button></div></div>
      {current.error && <p role="alert">Latest reading · {current.error}</p>}
      <div className="tiles">
        {[["temperature","Temperature","°C"],["humidity","Relative humidity","%"],["wifi","Wi-Fi quality",""]].map(([key,name,unit])=>
        <article className={key} key={key}><Art wifi={key==="wifi"}/><div className="label"><Icon type={key}/>{name}</div>
        <b>{key==="wifi"?row?.wifiQuality??"—":row?.[key]?.toFixed(1)??"—"}<em>{unit}</em></b></article>)}
      </div>
      <div className="flex caption"><span>{row?"Last reading "+new Date(stamp).toLocaleDateString("en-US")+" "+time(stamp):"Waiting for readings"}</span><span>Every 60 seconds</span></div>
    <section className="brief">
      <div className="flex"><h2>Summary</h2><a href="#events">All events →</a></div>
      <div className="numbers">
        <div>Estimated uptime · 6h<strong>{availability(hist.data,hist.end)}</strong></div>
        <div>New alerts · 24h<strong>{count("open")}</strong></div>
        <div>Recoveries · 24h<strong>{count("close")}</strong></div>
      </div>
      {events.error&&<p role="alert">Could not load events · {events.error}</p>}
      {rows?.length===0&&<p>No notifications in the last 24 hours</p>}
      {rows?.slice(0,3).map(e=><div className="flex recent" key={e.at+e.label}><b>{e.label}</b><span>{new Date(e.at).toLocaleString("en-US",{hour12:false})}</span></div>)}
    </section>
    <div className="flex heading"><h2>Last 6 hours</h2><a href="#trends">View trends →</a></div>
    <Plots hours={6} hist={{...hist,data:hist.data?.filter(p=>p.t>=hist.end-6*hour)}}/>
  </>
}
function Trends({device,token,cycle,now}){
  const [hours,choose]=useState(6),[day,pick]=useState("");
  const today=localDay(new Date(now)),min=localDay(shift(today,-6));
  const date=day&&day>=min&&day<=today?day:"";
  const start=date?+shift(date,0):0,end=date?+shift(date,1):0;
  const n=date?Math.min(168,Math.max(1,Math.ceil((now-start)/hour)+1)):hours;
  const hist=useData("/history?hours="+n,token,date&&date!==today?0:cycle,device);
  const view=date?{...hist,path:date,end,data:hist.data?.filter(r=>r.t>=start&&r.t<end)}:hist;
  return <>
    <section className="flex toolbar"><div className="ranges">{[1,6,12,24].map(h=><button key={h} aria-pressed={!date&&h===hours} onClick={()=>{pick("");choose(h)}}>{h}H</button>)}</div>
      <label>Daily readings for the last seven days <input type="date" min={min} max={today} value={date} onChange={e=>pick(e.target.value)}/></label>
    </section>
    <div className="flex heading"><h2>{date||"Last "+hours+" hours"}</h2><span>{view.data?.length??"—"} readings</span></div>
    <Plots hist={view} hours={date?(end-start)/hour:hours}/>
  </>
}
export default function Reading({token,logout,busy,preview=false,profile={}}){
  const owner=profile.sub||"local";
  const [list,L]=useState(()=>registry(owner,preview)),[device,setDevice]=useState(preview?"SIM-02":primary),[warning,W]=useState("");
  const name=list.find(d=>d.id===device).name;
  function save(id,value){
    const label=value.trim();
    if(!label||list.some(d=>d.id!==id&&d.name===label)){W("Enter a unique device name");return false}
    const next=list.some(d=>d.id===id)?list.map(d=>d.id===id?{id,name:label}:d):[...list,{id,name:label}];
    try{localStorage.setItem(storeKey(owner),JSON.stringify(next));L(next);W("");return true}
    catch{W("Allow local storage to save changes");return false}
  }
  const [page,setPage]=useState(route),[cycle,update]=useState(0),[now,tick]=useState(Date.now());
  useEffect(()=>{
    const change=()=>{setPage(route());tick(Date.now());window.scrollTo(0,0)};
    window.addEventListener("hashchange",change);
    const poll=setInterval(()=>update(x=>x+1),60000);
    const clock=setInterval(()=>tick(Date.now()),10000);
    return ()=>{clearInterval(poll);clearInterval(clock);window.removeEventListener("hashchange",change)};
  },[]);
  return <div className="shell">
    <aside>
      <div className="brand"><svg width="34" height="32" viewBox="0 0 34 32" fill="none" stroke="#98edc7" strokeWidth="3">{[7,14,21].map(y=><path key={y} d={'M2 '+y+'q7 -6 15 0t15 0'}/>)}</svg>Room Sense</div>
      <nav aria-label="Main menu">{Object.entries(pages).map(([key,title])=><a key={key} href={"#"+key} aria-current={page===key?"page":undefined}><Icon type={key}/>{title}</a>)}</nav>
      <button disabled={busy} onClick={logout}>{preview?"Reload":"Sign out ↗"}</button>
    </aside>
    <main className="wrap" key={device}>
      <div className="chooser"><span className="eyebrow">{device}</span><select aria-label="Switch device" value={device} onChange={e=>setDevice(e.target.value)}>{list.map(d=><option key={d.id} value={d.id}>{d.name} · {demo(d.id)?"Demo":"Live "+d.id.slice(-2)}</option>)}</select></div>
      {demo(device)&&<div className="demo">Demo mode · Events and readings are simulated separately. Settings stay in this browser. No email is sent.</div>}
      {warning&&<p role="alert">{warning}</p>}
      {page!=="overview"&&<h1 className="title">{pages[page]}</h1>}
      {page==="overview"&&<Overview {...{device,name,owner,token,cycle,update,now}}/>}
      {page==="network"&&<Network {...{device,token,cycle,useData,update}}/>}
      {page==="trends"&&<Trends {...{device,token,cycle,now}}/>}
      {page==="devices"&&<Devices {...{list,token,cycle,useData,now,save}} preview={preview} current={device} select={id=>{setDevice(id);location.hash="overview"}}/>}
      {page==="events"&&<History device={device} token={token}/>}
      {page==="settings"&&<Alarm device={device} owner={owner} inline token={token} cycle={0}/>}
      {page==="account"&&<section className="account"><h2>Sign-in details</h2>
        {[["Account",profile.email||profile["cognito:username"]||profile.sub||"—"],["Sign-in method",preview?"Demo":"Amazon Cognito"],["Device",device],["Time zone",zone]].map(([k,v])=><div className="flex recent" key={k}>{k}<b>{v}</b></div>)}
        <button className="reload" onClick={logout} disabled={busy}>Sign out ↗</button></section>}
      <footer>{zone} / Offline after 3 minutes without a reading</footer>
    </main>
  </div>
}
