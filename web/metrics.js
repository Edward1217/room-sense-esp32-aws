export const hour=3600000;
export function localDay(d){
  return [d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-");
}
export function shift(day,n){
  const d=new Date(day+"T00:00:00");
  d.setDate(d.getDate()+n);
  return d;
}
export function availability(rows,end){
  if(!rows?.length)return "—";
  const start=end-6*hour;
  let cursor=start,total=0;
  for(const {t} of rows){
    const stop=Math.min(end,t+180000);
    total+=Math.max(0,stop-Math.max(t,cursor));
    cursor=Math.max(cursor,stop);
  }
  return (100*total/(end-start)).toFixed(2)+"%";
}
export function summary(rows){
  if(!rows?.length)return;
  return Object.fromEntries(["temperature","humidity"].map(k=>{
    const v=rows.map(r=>r[k]);
    return [k,{min:Math.min(...v),max:Math.max(...v),avg:v.reduce((a,b)=>a+b,0)/v.length}];
  }));
}
