import React,{useState} from "react";
const clock=t=>new Date(t).toTimeString().slice(0,5);
export default function Chart({field,hist,stats,hours}){
  const [target,set]=useState(null);
  const temp=field==="temperature", unit=temp?"°C":"%";
  const data=hist.data||[], summary=stats?.[field];
  const end=Math.max(hist.end||Date.now(),data.at(-1)?.t||0), duration=hours*3600000;
  const x=t=>100*(1+(t-end)/duration);
  const values=data.map(p=>p[field]), low=Math.min(...values), high=Math.max(...values);
  const step=Math.max(.1,Math.ceil((high-low)*3)/10);
  const bottom=Math.round(((low+high)/2-2*step)*10)/10;
  const y=v=>100-(v-bottom)*25/step;
  const segments=[];
  data.forEach((p,i)=>{
    if(!i || p.t-data[i-1].t>120000)segments.push([]);
    segments.at(-1).push(p);
  });
  const point=target===null?null:data.reduce((a,p)=>Math.abs(x(p.t)-target)<Math.abs(x(a.t)-target)?p:a,data[0]);
  return <section className={field}>
    <h3>{temp?"Temperature":"Relative humidity"} · {unit}</h3>
    {!data.length?<div className="empty">{hist.pending?"Loading…":hist.error?"Could not load historical data":"No readings in this period"}</div>:
    <div className="plot" onPointerLeave={()=>set(null)} onPointerMove={e=>{
      const r=e.currentTarget.getBoundingClientRect();set(100*(e.clientX-r.left)/r.width);
    }} onPointerDown={e=>{const r=e.currentTarget.getBoundingClientRect();set(100*(e.clientX-r.left)/r.width)}}>
      {[0,1,2,3,4].map(i=><div className="grid" style={{bottom:i*25+'%'}} key={i}><span>{(bottom+i*step).toFixed(1)}</span></div>)}
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-label={temp?"Temperature trend":"Humidity trend"}>
        <defs><linearGradient id={field} x2="0" y2="1" gradientUnits="userSpaceOnUse" gradientTransform="scale(100)"><stop stopColor="currentColor" stopOpacity=".25"/><stop offset="1" stopColor="currentColor" stopOpacity=".02"/></linearGradient></defs>
        {segments.map((seg,i)=>{
          const path="M"+seg.map(p=>x(p.t)+","+y(p[field])).join(" L");
          return <g key={i}><path d={path+" V100 H"+x(seg[0].t)+" Z"} fill={"url(#"+field+")"}/>
          <path d={path} stroke="currentColor" strokeWidth="2" vectorEffect="non-scaling-stroke" fill="none" strokeLinejoin="round"/></g>
        })}
      </svg>
      {segments.filter(s=>s.length===1).map(([p],i)=><i key={i} style={{left:x(p.t)+"%",top:y(p[field])+"%"}}/>)}
      {[0,1,2,3,4].map(i=><span className="xtick" key={i} style={{left:i*25+"%"}}>{clock(end-duration*(1-i/4))}</span>)}
      {point&&Math.abs(x(point.t)-target)<Math.max(1,120000/duration*100)&&<><i style={{left:x(point.t)+"%",top:y(point[field])+"%"}}/><output style={{left:Math.min(76,Math.max(24,x(point.t)))+"%"}}>{clock(point.t)} {point[field].toFixed(1)} {unit}</output></>}
    </div>}
    <div className="stats">{[["min","Minimum"],["avg","Average"],["max","Maximum"]].map(([k,title])=><div key={k}>{title}<b>{summary?.[k]?.toFixed(k==="avg"?2:1)??"—"}</b></div>)}</div>
  </section>
}
