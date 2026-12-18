import {primary,demo,prefix,simulate,registry,storeKey} from "./fleet.js";
import React,{useEffect,useRef,useState} from "react";
import {root} from "./api.js";
import "./alarm.css";

const limits=[
  ["highTemp","High temperature","°C",-40,85],["lowTemp","Low temperature","°C",-40,85],
  ["highHumidity","High humidity","%",0,100],["lowHumidity","Low humidity","%",0,100]
];
const flags=["alarmEnabled","emailEnabled","recoveryEnabled",...limits.map(([k])=>k+"Enabled")];
const minutes=[5,15,30,60];
function validate(s){
  for(const [k,name,,min,max] of limits){
    const n=Number(s[k]);
    if(s[k]===""||!Number.isFinite(n)||n<min||n>max||!Number.isInteger(n*10))
      return name+" — Enter a value from "+min+" to "+max+" with up to one decimal place.";
  }
  if(+s.lowTemp>=+s.highTemp)return "The low temperature must be below the high temperature.";
  if(+s.lowHumidity>=+s.highHumidity)return "The low humidity must be below the high humidity.";
  return "";
}
async function request(token,body,device,owner){
  if(demo(device))return simulate(device,"/alarm-settings",owner,body);
  const ctrl=new AbortController(),timer=setTimeout(()=>ctrl.abort(),15000);
  try{
    const headers={Authorization:"Bearer "+token};
    if(body)headers["Content-Type"]="application/json";
    const res=await fetch(root+prefix(device)+"/alarm-settings",{method:body?"PUT":"GET",headers,
      body:body?JSON.stringify(body):undefined,signal:ctrl.signal,cache:"no-store",redirect:"error"});
    if(!res.ok)throw Error(res.status+" · "+({
      400:"Check the settings.",401:"Session expired. Sign in again.",403:"Only the device owner can manage alerts.",
      404:"Alert settings not found.",409:"Settings changed. Reload before editing.",503:"Check OWNER_SUB in Lambda."
    }[res.status]||"Service temporarily unavailable."));
    const d=await res.json(),s=d.settings;
    if(d.deviceId!==device||!Number.isInteger(d.version)||!s||flags.some(k=>typeof s[k]!=="boolean")||
       limits.some(([k])=>typeof s[k]!=="number")||validate(s)||!minutes.includes(s.cooldownMinutes))
       throw Error("Unexpected settings format. Check API.");
    return d;
  }catch(e){
    if(e.name==="AbortError"||e instanceof TypeError)throw Error(body?"Save unconfirmed. Reload to check.":"Read failed. Check the network or CORS.");
    throw e;
  }finally{clearTimeout(timer)}
}
export default function Alarm({token,cycle,inline=false,device=primary,owner}){
  const Panel=inline?"section":"dialog";
  const modal=useRef(),seq=useRef(0);
  const [data,setData]=useState(),[draft,edit]=useState(),[error,fail]=useState(""),
    [saving,busy]=useState(false),[saved,notice]=useState(false);
  async function load(open=false){
    const id=++seq.current;
    if(open){edit(null);fail("");notice(false)}
    try{
      const d=await request(token,null,device,owner);
      if(seq.current!==id)return;
      setData(d);if(open)edit(d.settings);
    }catch(e){if(seq.current===id){setData(null);if(open)fail(e.message)}}
  }
  useEffect(()=>{if(inline)load(true);else if(!modal.current.open)load()},[token,cycle]);
  useEffect(()=>{if(saved){const t=setTimeout(()=>notice(false),4000);return ()=>clearTimeout(t)}},[saved]);
  function close(){if(!saving){if(inline)return load(true);++seq.current;modal.current.close();edit(null);fail("")}}
  function change(k,v){edit({...draft,[k]:v})}
  const issue=draft?validate(draft):"";
  const patch={};
  if(draft)for(const [k,v] of Object.entries(draft)){
    const value=typeof v==="boolean"?v:Number(v);
    if(value!==data.settings[k])patch[k]=value;
  }
  async function submit(e){
    e.preventDefault();
    if(saving||error||issue||!Object.keys(patch).length)return;
    busy(true);
    try{
      const d=await request(token,{...patch,version:data.version},device,owner);
      setData(d);if(inline)edit(d.settings);else{edit(null);modal.current.close()}notice(true);
    }catch(e){fail(e.message)}finally{busy(false)}
  }
  function toggle(k,name){
    return <button type="button" className="switch" role="switch" aria-label={name} aria-checked={draft[k]}
      onClick={()=>change(k,!draft[k])}/>;
  }
  const s=data?.settings;
  const label=!s?data===null?"Unknown":"Loading":!s.alarmEnabled?"Off":!s.emailEnabled?"Email off":
    !limits.some(([k])=>s[k+"Enabled"])?"No rules":"On";
  return <>
    {!inline&&<button className="alarmOpen" onClick={()=>{modal.current.showModal();load(true)}}>
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M5 11a7 7 0 0 1 14 0v3l2 4H3l2-4zM10 21q2 2 4 0M12 4V2"/></svg>
      Alert settings<span className={label==="On"?"on":""}>{label}</span>
    </button>}
    {saved&&<div role="status" className="saved">✓ Alert settings saved</div>}
    <Panel ref={modal} className={inline?"alarm inline":"alarm"} aria-labelledby="alarmTitle" onCancel={e=>{e.preventDefault();close()}}>
      <form onSubmit={submit} noValidate>
        {inline?<h2 id="alarmTitle">Notifications and thresholds</h2>:<header className="flex"><div><div className="eyebrow">{device}</div><h2 id="alarmTitle">Alert settings</h2></div>
          <button type="button" aria-label="Close" disabled={saving} onClick={close}>×</button></header>}
        {!draft&&!error&&<p role="status">Loading settings…</p>}
        {draft&&<fieldset disabled={saving||!!error}>
          <div className="flex master"><div><b>Enable alerts</b><div>{draft.alarmEnabled?"Monitor the conditions below":"Pause alerts and keep settings"}</div></div>{toggle("alarmEnabled","Enable alerts")}</div>
          <div className="thresholds">{limits.map(([k,name,unit,min,max])=>
            <div key={k} className={unit==="%"?"humidity":"temperature"}>
              <div className="flex"><b>{name}</b>{toggle(k+"Enabled",name+" alert")}</div>
              <label><input type="number" aria-label={name+" threshold"} step="0.1" min={min} max={max}
                value={draft[k]} onChange={e=>change(k,e.target.value)}/>{unit}</label>
            </div>)}</div>
          <div className="flex option">{demo(device)?"Email notifications (simulated)":"Email notifications"}{toggle("emailEnabled","Email notifications")}</div>
          <div className="flex option">Notify on recovery{toggle("recoveryEnabled","Notify on recovery")}</div>
          <label className="flex option">Reminder interval<select value={draft.cooldownMinutes} onChange={e=>change("cooldownMinutes",+e.target.value)}>
            {minutes.map(m=><option value={m} key={m}>{m} minutes</option>)}</select></label>
          {!draft.emailEnabled&&<p>Alert and recovery emails are off.</p>}
        </fieldset>}
        {(issue||error)&&<p role="alert">{error||issue}</p>}
        <div className="flex actions"><button type="button" disabled={saving} onClick={close}>Cancel</button>
        {error?<button className="reload" type="button" onClick={()=>load(true)}>Reload</button>:
          <button className="reload" disabled={saving||!!issue||!Object.keys(patch).length}>{saving?"Saving…":"Save settings"}</button>}</div>
      </form>
    </Panel>
  </>
}
