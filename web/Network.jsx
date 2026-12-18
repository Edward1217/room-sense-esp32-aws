import React,{useState} from "react";
import {analyze,levels,label,numeric} from "./network.js";
import "./network.css";
const clock=t=>new Date(t).toLocaleTimeString("en-GB",{hour12:false});
const signal=r=>numeric(r)?r.rssi+" dBm":label(r)||"—";
function Graph({report,start,end}){
 const [cursor,set]=useState(null),[mode,choose]=useState("auto");
 const db=report.precise.length>0&&(mode!=="labels"||!report.usable.length);
 const points=db?report.precise:report.usable;
 const x=t=>(t-start)*100/(end-start);
 const y=r=>db?(-r.rssi-10)/100*100:(6-levels.indexOf(label(r)))*100/6;
 const ticks=db?[-10,-30,-50,-70,-90,-110]:levels.slice().reverse();
 const paths=[];
 points.forEach((r,i)=>{
   const a=x(r.t),b=Math.max(0,Math.min(100,y(r)));
   if(!i||r.t-points[i-1].t>120000)paths.push([]);
   paths.at(-1).push([a,b]);
 });
 const pick=e=>{const box=e.currentTarget.getBoundingClientRect();set((e.clientX-box.left)/box.width*100)};
 const p=cursor===null?null:points.reduce((a,b)=>!a||Math.abs(cursor-x(a.t))>Math.abs(cursor-x(b.t))?b:a,null);
 return <section className="netgraph">
  <div className="flex"><h2>Signal trend</h2>{report.precise.length>0&&report.usable.length>0&&<div className="ranges"><button aria-pressed={db} onClick={()=>choose("auto")}>dBm</button><button aria-pressed={!db} onClick={()=>choose("labels")}>Rating</button></div>}</div>
  <p>{db?"RSSI closer to 0 means stronger signal. Chart range −110 to −10 dBm. Hover for raw values.":"Using device Wi-Fi ratings. Update the firmware and readings API to see dBm."}</p>
  {points.length?<div className="signalplot" onPointerMove={pick} onPointerDown={pick} onPointerLeave={()=>set(null)}>
   {ticks.map((v,i)=><div className="grid" key={v} style={{top:i*100/(ticks.length-1)+"%"}}><span>{v}</span></div>)}
   {report.gaps.map(g=><div className="outage" key={g.from} style={{left:x(g.from)+"%",width:x(g.to)-x(g.from)+"%"}}/>)}
   <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-label="Signal over time">{paths.map((seg,i)=><polyline key={i} points={seg.join(" ")} stroke="#0b866e" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" fill="none" vectorEffect="non-scaling-stroke"/>)}</svg>
   {paths.filter(s=>s.length===1).map(([[a,b]],i)=><i key={i} style={{left:a+"%",top:b+"%"}}/>)}
   {[0,1,2,3,4].map(i=><span className="xtick" key={i} style={{left:i*25+"%"}}>{clock(start+i*(end-start)/4).slice(0,5)}</span>)}
   {p&&Math.abs(x(p.t)-cursor)<Math.max(1,6000000/(end-start))&&<output style={{top:"24%",left:Math.min(72,Math.max(28,x(p.t)))+"%"}}>{clock(p.t)} · {db?signal(p):label(p)}</output>}
  </div>:<div className="empty">No signal data for this period</div>}
  <p><span className="swatch"/> Orange indicates gaps. {points.length} / {report.rows.length} readings with{db?" RSSI":" signal ratings"}.</p>
 </section>
}
export default function Network({device,token,cycle,update,useData}){
 const [h,H]=useState(6);
 const hist=useData("/history?hours="+(h+1),token,cycle,device);
 const events=useData("/alarm-history",token,cycle,device);
 const end=hist.end||Date.now(),start=end-h*3600000;
 const m=analyze(hist.data||[],start,end);
 const notices=events.data?.filter(e=>e.kind==="Connectivity"&&e.action==="open"&&e.at>=start&&e.at<=end);
 const r=m.rows.at(-1),gaps=m.gaps.slice().reverse();
 const values=m.precise.map(p=>p.rssi);
 const [limit,more]=useState(5);
 return <div className="net">
  <div className="flex"><div className="ranges">{[1,6,12,24].map(v=><button key={v} aria-pressed={h===v} onClick={()=>{H(v);more(5)}}>{v}H</button>)}</div>
   <button className="reload" disabled={hist.pending||events.pending} onClick={()=>update(n=>n+1)}>Refresh</button></div>
  {hist.error&&<p role="alert">Could not load readings · {hist.error}</p>}
  {events.error&&<p role="alert">Could not load offline alerts · {events.error}</p>}
  <div className="netcards">
   {[["Latest signal",signal(r),r?clock(r.t)+" · "+(label(r)||""):"No readings in range"],["Reading coverage",m.coverage==null?"—":m.coverage.toFixed(2)+"%",m.rows.length+" readings"],["Offline alerts",notices?.length??"—","From event history"],["Wi-Fi reconnects",m.reconnects??"—",m.reconnects==null?"Requires two counts from one boot":"Observed count"]].map(([k,v,n])=><section key={k}>{k}<strong>{v}</strong><span>{n}</span></section>)}
  </div>
  {hist.pending&&!hist.data&&<p role="status">Loading…</p>}
  <Graph key={h} report={m} start={start} end={end}/>
  {values.length>0&&<div className="netstats">Weakest {Math.min(...values)} Average {(values.reduce((a,b)=>a+b,0)/values.length).toFixed(1)} Strongest {Math.max(...values)} dBm</div>}
  <section><div className="flex"><h2>Reporting gaps · {hist.data?gaps.length:"—"}</h2><a href="#events">View offline alerts →</a></div>
  <p>Each reading covers the next 180 seconds. Only uncovered time in this window counts as a gap. Power, network or upload failures can all cause gaps.</p>
  {gaps.slice(0,limit).map(g=><div className="gaprow" key={g.from}><b>{clock(g.from)} – {g.open?"Ongoing":clock(g.to)}</b><span>{Math.floor((g.to-g.from)/60000)} min {Math.floor((g.to-g.from)/1000)%60} s</span><span>Before gap {signal(g.before)}</span></div>)}
  {gaps.length>limit&&<button onClick={()=>more(limit+5)}>Show more ↓</button>}
  {hist.data&&!gaps.length&&<p>{m.rows.length?"No gaps detected.":"No readings to determine when the gap started."}</p>}
  <p>Updated every 60 seconds with a lookback of 1 hour. Without a prior sample, initial status is unknown. Wi-Fi reconnects count increases within the same boot only.</p></section>
 </div>
}
