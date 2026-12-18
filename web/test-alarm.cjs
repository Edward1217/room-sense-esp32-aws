const assert=require('node:assert/strict'),esbuild=require('esbuild')
let states=[],i,ref={open:false,showModal(){this.open=true},close(){this.open=false}},seq={current:0},first=true,effect
const react={Fragment:'fragment',useRef:()=>i++===0?{current:ref}:seq,useEffect:fn=>{if(first){effect=fn;first=false}},useState:x=>{let j=i++;if(!(j in states))states[j]=x;return [states[j],v=>states[j]=v]},createElement:(type,props,...children)=>({type,props,children})}
const result=esbuild.buildSync({entryPoints:['Alarm.jsx'],bundle:true,write:false,format:'cjs',external:['react'],loader:{'.css':'empty'}})
const m={exports:{}}
new Function('module','require',result.outputFiles[0].text)(m,()=>react)
let nodes
function render(){nodes=[];i=0;function walk(n){if(Array.isArray(n))return n.forEach(walk);if(n?.type){nodes.push(n);walk(n.children)}}walk(m.exports.default({token:'demo',cycle:0}))}
function get(name){render();return nodes.find(n=>n.props?.['aria-label']===name||(n.type!=="b"&&n.children.includes(name)))}
const tick=()=>new Promise(resolve=>setImmediate(resolve))
let s={lowTemp:15,highTemp:30,lowHumidity:30,highHumidity:70,cooldownMinutes:30}
for(let k of ['lowTemp','highTemp','lowHumidity','highHumidity','alarm','email','recovery'])s[k+'Enabled']=true
let status=200,version=0,puts=[]
global.fetch=async (url,opts)=>{
 assert.equal(url,'https://example.invalid/alarm-settings')
 assert.equal(opts.headers.Authorization,'Bearer demo')
 if(opts.method==='PUT'){
  const body=JSON.parse(opts.body);puts.push({...body})
  if(status===200){delete body.version;s={...s,...body};version++}
 }
 return {ok:status===200,status,json:async()=>({deviceId:'ESP32-Environment-01',settings:s,version})}
}
async function test(){
 render();effect();await tick()
 assert.ok(get('On'));get('Alert settings').props.onClick();await tick()
 for(let value of ['14','', '99','29.55']){
  get('High temperature threshold').props.onChange({target:{value}})
  assert.ok(get('Save settings').props.disabled)
 }
 get('High temperature threshold').props.onChange({target:{value:'29.5'}})
 const save=()=>{render();return nodes.find(n=>n.type==='form').props.onSubmit({preventDefault(){}})}
 await save();assert.deepEqual(puts[0],{highTemp:29.5,version:0});assert.ok(!ref.open)
 get('Alert settings').props.onClick();await tick();get('Enable alerts').props.onClick()
 status=409;await save();assert.deepEqual(puts[1],{alarmEnabled:false,version:1})
 for(let code of [409,401,403]){
  render();assert.ok(nodes.find(n=>n.props?.role==='alert').children[0].startsWith(String(code)))
  status=code===409?401:code===401?403:200
  get('Reload').props.onClick();await tick()
 }
 assert.equal(get('High temperature threshold').props.value,29.5)
 get('Cancel').props.onClick();assert.equal(puts.length,2)
 console.log('PASS read / validation / versioned PUT / conflict / 401 / 403 / reload / cancel')
}
test().catch(e=>{console.error(e);process.exitCode=1})
