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
  <div className="flex"><h2>訊號趨勢</h2>{report.precise.length>0&&report.usable.length>0&&<div className="ranges"><button aria-pressed={db} onClick={()=>choose("auto")}>dBm</button><button aria-pressed={!db} onClick={()=>choose("labels")}>等級</button></div>}</div>
  <p>{db?"RSSI 越接近 0，訊號越強。圖表範圍 −110 至 −10 dBm，游標顯示原值。":"沿用設備回報的 Wi-Fi 等級。更新韌體和讀取 API 後可查看 dBm。"}</p>
  {points.length?<div className="signalplot" onPointerMove={pick} onPointerDown={pick} onPointerLeave={()=>set(null)}>
   {ticks.map((v,i)=><div className="grid" key={v} style={{top:i*100/(ticks.length-1)+"%"}}><span>{v}</span></div>)}
   {report.gaps.map(g=><div className="outage" key={g.from} style={{left:x(g.from)+"%",width:x(g.to)-x(g.from)+"%"}}/>)}
   <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-label="訊號隨時間變化">{paths.map((seg,i)=><polyline key={i} points={seg.join(" ")} stroke="#0b866e" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" fill="none" vectorEffect="non-scaling-stroke"/>)}</svg>
   {paths.filter(s=>s.length===1).map(([[a,b]],i)=><i key={i} style={{left:a+"%",top:b+"%"}}/>)}
   {[0,1,2,3,4].map(i=><span className="xtick" key={i} style={{left:i*25+"%"}}>{clock(start+i*(end-start)/4).slice(0,5)}</span>)}
   {p&&Math.abs(x(p.t)-cursor)<Math.max(1,6000000/(end-start))&&<output style={{top:"24%",left:Math.min(72,Math.max(28,x(p.t)))+"%"}}>{clock(p.t)} · {db?signal(p):label(p)}</output>}
  </div>:<div className="empty">此時段沒有可用的訊號資料</div>}
  <p><span className="swatch"/> 橘色代表量測中斷。{points.length} / {report.rows.length} 筆具有{db?" RSSI":"訊號等級"}。</p>
 </section>
}
export default function Network({device,token,cycle,update,useData}){
 const [h,H]=useState(6);
 const hist=useData("/history?hours="+(h+1),token,cycle,device);
 const events=useData("/alarm-history",token,cycle,device);
 const end=hist.end||Date.now(),start=end-h*3600000;
 const m=analyze(hist.data||[],start,end);
 const notices=events.data?.filter(e=>e.kind==="設備連線"&&e.action==="open"&&e.at>=start&&e.at<=end);
 const r=m.rows.at(-1),gaps=m.gaps.slice().reverse();
 const values=m.precise.map(p=>p.rssi);
 const [limit,more]=useState(5);
 return <div className="net">
  <div className="flex"><div className="ranges">{[1,6,12,24].map(v=><button key={v} aria-pressed={h===v} onClick={()=>{H(v);more(5)}}>{v}H</button>)}</div>
   <button className="reload" disabled={hist.pending||events.pending} onClick={()=>update(n=>n+1)}>立即更新</button></div>
  {hist.error&&<p role="alert">量測讀取失敗 · {hist.error}</p>}
  {events.error&&<p role="alert">離線通知讀取失敗 · {events.error}</p>}
  <div className="netcards">
   {[["最後訊號",signal(r),r?clock(r.t)+" · "+(label(r)||""):"無區間內量測"],["量測涵蓋率",m.coverage==null?"—":m.coverage.toFixed(2)+"%",m.rows.length+" 筆量測"],["離線通知",notices?.length??"—","依事件紀錄統計"],["Wi-Fi 重連",m.reconnects??"—",m.reconnects==null?"需同次開機的兩筆計數":"觀測到的次數"]].map(([k,v,n])=><section key={k}>{k}<strong>{v}</strong><span>{n}</span></section>)}
  </div>
  {hist.pending&&!hist.data&&<p role="status">讀取中…</p>}
  <Graph key={h} report={m} start={start} end={end}/>
  {values.length>0&&<div className="netstats">最弱 {Math.min(...values)}　平均 {(values.reduce((a,b)=>a+b,0)/values.length).toFixed(1)}　最強 {Math.max(...values)} dBm</div>}
  <section><div className="flex"><h2>量測中斷 · {hist.data?gaps.length:"—"} 段</h2><a href="#events">查詢離線通知 →</a></div>
  <p>每筆量測涵蓋之後 180 秒。超過後才計入中斷，僅計算所選時段。停電、網路或上傳異常都可能造成缺口。</p>
  {gaps.slice(0,limit).map(g=><div className="gaprow" key={g.from}><b>{clock(g.from)} – {g.open?"持續中":clock(g.to)}</b><span>{Math.floor((g.to-g.from)/60000)} 分 {Math.floor((g.to-g.from)/1000)%60} 秒</span><span>中斷前 {signal(g.before)}</span></div>)}
  {gaps.length>limit&&<button onClick={()=>more(limit+5)}>顯示更多 ↓</button>}
  {hist.data&&!gaps.length&&<p>{m.rows.length?"未偵測到中斷。":"沒有量測，無法判斷中斷起點。"}</p>}
  <p>每 60 秒更新，查詢前多讀 1 小時。開頭若沒有先前量測，無法判斷當時是否離線。Wi-Fi 重連只計算同次開機的計數增量。</p></section>
 </div>
}
