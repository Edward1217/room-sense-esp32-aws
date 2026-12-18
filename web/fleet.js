export const primary="ESP32-Environment-01";
export const demo=id=>id==="SIM-02"||id==="SIM-03";
export const physical=id=>/^ESP32-Environment-0[1-9]$/.test(id);
export function prefix(id){
 if(!physical(id))throw Error("Invalid device");
 return id===primary?"":"/devices/"+id.slice(-2);
}
export function storeKey(owner){return "room26:"+encodeURIComponent(owner)}
export function registry(owner,preview=false){
 const base=[{id:primary,name:"Bedroom"},{id:"SIM-02",name:"Living room"},{id:"SIM-03",name:"Garage"}];
 if(preview){
  let saved=[];
  try{saved=JSON.parse(localStorage.getItem(storeKey(owner)))||[]}catch{}
  return base.slice(1).map(d=>{
   const s=Array.isArray(saved)&&saved.find(r=>r?.id===d.id);
   return typeof s?.name==="string"?{...d,name:s.name}:d;
  });
 }
 try{
  const list=JSON.parse(localStorage.getItem(storeKey(owner)));
  if(Array.isArray(list)&&list[0]?.id===primary&&new Set(list.map(d=>d.id)).size===list.length&&list.every(d=>(physical(d.id)||demo(d.id))&&typeof d.name==="string"&&d.name.trim()))return list;
 }catch{}
 return base;
}
const minute=60000;
function row(id,t,anchor){
 const garage=id==="SIM-03",ago=(anchor-t)/minute;
 const rssi=Math.round((garage?-66:-54)+5*Math.sin(t/minute/8)-(garage?15:25)*Math.exp(-Math.pow((ago-(garage?12:31))/6,2)));
 const wifiQuality=rssi>=-50?"Very Good":rssi>=-60?"Good":rssi>=-67?"Reliable":rssi>=-70?"Fair":rssi>=-80?"Weak":"Very Poor";
 const phase=t/minute/90;
 return {deviceId:id,t,timestamp:new Date(t).toISOString(),temperature:+((id==="SIM-02"?22:13)+1.8*Math.sin(phase)).toFixed(1),humidity:+(54+6*Math.cos(phase)).toFixed(1),wifiQuality,rssi,bootId:"example",wifiReconnects:!garage&&ago<=20?1:0};
}
export function simulate(id,path,owner,body,now=Date.now()){
 if(!demo(id))throw Error("Invalid simulated device");
 const [route,qs]=path.split("?"),q=new URLSearchParams(qs);
 const offline=id==="SIM-03",anchor=Math.floor(Number(sessionStorage.getItem("room26:start:"+id)||now)/minute)*minute;
 if(!sessionStorage.getItem("room26:start:"+id))sessionStorage.setItem("room26:start:"+id,String(anchor));
 const latest=offline?anchor-12*minute:Math.floor(now/minute)*minute;
 const sample=t=>t<=latest&&(offline||t<anchor-30*minute||t>=anchor-20*minute);
 if(route==="/latest")return row(id,latest,anchor);
 if(route==="/history"){
  const result=[];
  for(let t=Math.ceil((now-Number(q.get("hours"))*3600000)/minute)*minute;t<=latest;t+=minute)if(sample(t))result.push(row(id,t,anchor));
  return result;
 }
 if(route==="/alarm-settings"){
  const key=storeKey(owner)+":"+id;
  const saved=JSON.parse(localStorage.getItem(key))||{deviceId:id,version:0,settings:{lowTemp:15,highTemp:30,lowHumidity:30,highHumidity:70,alarmEnabled:true,emailEnabled:false,recoveryEnabled:true,highTempEnabled:true,lowTempEnabled:true,highHumidityEnabled:true,lowHumidityEnabled:true,cooldownMinutes:30}};
  if(body){
   const {version,...patch}=body;
   if(version!==saved.version)throw Error("409 Reload");
   saved.settings={...saved.settings,...patch};saved.version++;localStorage.setItem(key,JSON.stringify(saved));
  }
  return saved;
 }
 if(route!=="/alarm-history")throw Error("Unknown query");
 const start=Number(q.get("from")||now-86400000),end=Number(q.get("to")||now);
 if(q.has("metric")){
  let cur=start,total=0;
  for(let t=Math.floor(start/minute)*minute-3*minute;t<end;t+=minute)if(sample(t)){
   const stop=Math.min(t+3*minute,end);
   total+=Math.max(0,stop-Math.max(cur,t));cur=Math.max(cur,stop);
  }
  return {percent:total?+(100*total/(end-start)).toFixed(2):null};
 }
 const events=offline?[[9,"Connectivity","Device offline","Sample age 182 s"],[44,"Low temperature","Low temperature alert","Temperature 13 °C"]]:
 [[20,"Connectivity","Device back online","",7],[27,"Connectivity","Device offline","Sample age 182 s"],[40,"High temperature","High temperature recovered","Temperature 24 °C",10],[50,"High temperature","High temperature alert","Temperature 31 °C"]];
 return {items:events.map(([ago,kind,label,detail,dur])=>({at:anchor-ago*minute,kind,label,detail,sample:"",action:dur?"close":"open",durationSeconds:dur&&anchor-(ago+dur)*minute>=start?dur*60:null})).filter(e=>e.at>=start&&e.at<end)};
}
