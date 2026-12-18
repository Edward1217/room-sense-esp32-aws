export const levels=["Very Poor","Weak","Fair","Reliable","Good","Very Good","Excellent"];
export const label=r=>r?.wifiQuality==="Generally Reliable"?"Reliable":r?.wifiQuality;
export const numeric=r=>Number.isInteger(r?.rssi)&&r.rssi<0&&r.rssi>=-127;
export const counter=r=>r?.bootId&&Number.isInteger(r.wifiReconnects)&&r.wifiReconnects>=0;
export function analyze(input,start,end){
 const records=input.filter(r=>r.t<=end).sort((a,b)=>a.t-b.t);
 const rows=records.filter(r=>r.t>=start),gaps=[];
 let covered=0,cursor=start,reconnects=null;
 for(let i=0;i<records.length;i++){
  const r=records[i],next=records[i+1];
  const stop=Math.min(end,r.t+180000);
  covered+=Math.max(0,stop-Math.max(cursor,r.t));cursor=Math.max(cursor,stop);
  const from=Math.max(start,r.t+180000),to=next?.t??end;
  if(to>from)gaps.push({from,to,open:!next,before:r});
  if(next&&next.t>=start&&counter(r)&&counter(next)&&r.bootId===next.bootId&&next.wifiReconnects>=r.wifiReconnects){
   reconnects=(reconnects??0)+next.wifiReconnects-r.wifiReconnects;
  }
 }
 const precise=rows.filter(numeric);
 const usable=rows.filter(r=>levels.includes(label(r)));
 return {rows,gaps,reconnects,precise,usable,coverage:records.length?100*covered/(end-start):null};
}
