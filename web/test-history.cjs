const assert=require('node:assert/strict'),esbuild=require('esbuild')
let states=[],i,ref={open:false,showModal(){this.open=true},close(){this.open=false}},seq={current:0},first=true,effect
const react={Fragment:'fragment',useRef:()=>i++===0?{current:ref}:seq,useEffect:fn=>{if(first){effect=fn;first=false}},useState:x=>{let j=i++;if(!(j in states))states[j]=x;return [states[j],v=>states[j]=v]},createElement:(type,props,...children)=>({type,props,children})}
const result=esbuild.buildSync({entryPoints:['History.jsx'],bundle:true,write:false,format:'cjs',external:['react'],loader:{'.css':'empty'}})
const m={exports:{}}
new Function('module','require',result.outputFiles[0].text)(m,()=>react)
let nodes
function render(){nodes=[];i=0;function walk(n){if(Array.isArray(n))return n.forEach(walk);if(n?.type){nodes.push(n);walk(n.children)}}walk(m.exports.default({token:'demo',cycle:0}))}
function get(name){render();return nodes.find(n=>n.props?.['aria-label']===name||(n.children.includes(name)))}
const tick=()=>new Promise(resolve=>setImmediate(resolve))
const items=[{label:'Low temperature alert',at:Date.now(),kind:'Low temperature',action:'open',detail:'Temperature 16.7 °C',sample:'2026-12-17T22:36:49Z'},
{label:'Device back online',at:Date.now(),kind:'Connectivity',action:'close',sample:'',detail:'',durationSeconds:4140}]
let file
global.document={createElement:()=>({click(){}})}
URL.createObjectURL=f=>{file=f;return "blob:test"}
global.fetch=async(url,o)=>{
 assert.equal(o.headers.Authorization,'Bearer demo')
 assert.ok(url.includes('/alarm-history?from='))
 return {ok:true,json:async()=>url.includes('metric=')?{percent:92.4}:{items}}
}
async function run(){
 await get('Search').props.onClick()
 assert.ok(get('Device back online'));assert.ok(get('1h 9min 0s'))
 await get('Estimate uptime').props.onClick()
 assert.ok(get('92.4%'))
 nodes.find(n=>n.type==='select').props.onChange({target:{value:'Low temperature'}})
 get('Export CSV ↓').props.onClick()
 const csv=await file.text()
 assert.ok(csv.includes('16.7')&&!csv.includes('Device back online'))
 nodes.find(n=>n.type==='input').props.onChange({target:{value:''}})
 assert.ok(get('Search').props.disabled)
 console.log('PASS history UI, duration, filtering, availability, CSV, dates')
}
run().catch(e=>{console.error(e);process.exitCode=1})
