import {primary,demo,prefix,simulate,registry,storeKey} from "./fleet.js";
import React,{useEffect,useRef,useState} from "react";
import {root} from "./api.js";
import "./alarm.css";

const limits=[
  ["highTemp","高溫","°C",-40,85],["lowTemp","低溫","°C",-40,85],
  ["highHumidity","高濕度","%",0,100],["lowHumidity","低濕度","%",0,100]
];
const flags=["alarmEnabled","emailEnabled","recoveryEnabled",...limits.map(([k])=>k+"Enabled")];
const minutes=[5,15,30,60];
function validate(s){
  for(const [k,name,,min,max] of limits){
    const n=Number(s[k]);
    if(s[k]===""||!Number.isFinite(n)||n<min||n>max||!Number.isInteger(n*10))
      return name+"請輸入 "+min+" 到 "+max+"，最多一位小數。";
  }
  if(+s.lowTemp>=+s.highTemp)return "低溫必須低於高溫。";
  if(+s.lowHumidity>=+s.highHumidity)return "低濕度必須低於高濕度。";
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
      400:"請檢查設定值。",401:"登入已失效，請重新登入。",403:"只有裝置擁有者能管理警報。",
      404:"找不到警報設定。",409:"設定已有更新，請重新載入後再編輯。",503:"請確認 Lambda 的 OWNER_SUB。"
    }[res.status]||"服務暫時無法使用。"));
    const d=await res.json(),s=d.settings;
    if(d.deviceId!==device||!Number.isInteger(d.version)||!s||flags.some(k=>typeof s[k]!=="boolean")||
       limits.some(([k])=>typeof s[k]!=="number")||validate(s)||!minutes.includes(s.cooldownMinutes))
       throw Error("警報設定格式異常，請確認 API。");
    return d;
  }catch(e){
    if(e.name==="AbortError"||e instanceof TypeError)throw Error(body?"未確認儲存結果，請重新載入核對。":"讀取失敗，請檢查網路或 CORS。");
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
  const label=!s?data===null?"狀態未知":"讀取中":!s.alarmEnabled?"已關閉":!s.emailEnabled?"郵件關閉":
    !limits.some(([k])=>s[k+"Enabled"])?"未選條件":"已開啟";
  return <>
    {!inline&&<button className="alarmOpen" onClick={()=>{modal.current.showModal();load(true)}}>
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M5 11a7 7 0 0 1 14 0v3l2 4H3l2-4zM10 21q2 2 4 0M12 4V2"/></svg>
      警報設定<span className={label==="已開啟"?"on":""}>{label}</span>
    </button>}
    {saved&&<div role="status" className="saved">✓ 警報設定已儲存</div>}
    <Panel ref={modal} className={inline?"alarm inline":"alarm"} aria-labelledby="alarmTitle" onCancel={e=>{e.preventDefault();close()}}>
      <form onSubmit={submit} noValidate>
        {inline?<h2 id="alarmTitle">通知與觸發條件</h2>:<header className="flex"><div><div className="eyebrow">{device}</div><h2 id="alarmTitle">警報設定</h2></div>
          <button type="button" aria-label="關閉" disabled={saving} onClick={close}>×</button></header>}
        {!draft&&!error&&<p role="status">讀取設定中…</p>}
        {draft&&<fieldset disabled={saving||!!error}>
          <div className="flex master"><div><b>警報總開關</b><div>{draft.alarmEnabled?"依下列條件監測":"暫停所有警報，保留設定"}</div></div>{toggle("alarmEnabled","警報總開關")}</div>
          <div className="thresholds">{limits.map(([k,name,unit,min,max])=>
            <div key={k} className={unit==="%"?"humidity":"temperature"}>
              <div className="flex"><b>{name}</b>{toggle(k+"Enabled",name+"警報")}</div>
              <label><input type="number" aria-label={name+"門檻"} step="0.1" min={min} max={max}
                value={draft[k]} onChange={e=>change(k,e.target.value)}/>{unit}</label>
            </div>)}</div>
          <div className="flex option">{demo(device)?"Email 通知（僅模擬）":"Email 通知"}{toggle("emailEnabled","Email 通知")}</div>
          <div className="flex option">恢復正常時通知{toggle("recoveryEnabled","恢復正常時通知")}</div>
          <label className="flex option">持續異常提醒間隔<select value={draft.cooldownMinutes} onChange={e=>change("cooldownMinutes",+e.target.value)}>
            {minutes.map(m=><option value={m} key={m}>{m} 分鐘</option>)}</select></label>
          {!draft.emailEnabled&&<p>目前不會寄送警報或恢復通知。</p>}
        </fieldset>}
        {(issue||error)&&<p role="alert">{error||issue}</p>}
        <div className="flex actions"><button type="button" disabled={saving} onClick={close}>取消</button>
        {error?<button className="reload" type="button" onClick={()=>load(true)}>重新載入</button>:
          <button className="reload" disabled={saving||!!issue||!Object.keys(patch).length}>{saving?"儲存中…":"儲存設定"}</button>}</div>
      </form>
    </Panel>
  </>
}
