const assert=require("node:assert/strict"),esbuild=require("esbuild");
const {renderToStaticMarkup}=require("react-dom/server"),React=require("react");
const bundle=esbuild.buildSync({entryPoints:["Reading.jsx"],bundle:true,write:false,format:"cjs",external:["react"],loader:{".css":"empty"}});
const m={exports:{}};
new Function("module","require",bundle.outputFiles[0].text)(m,require);
for(const [route,marker] of Object.entries({overview:"Summary",devices:"Add a physical device",network:"Signal trend",trends:"Daily readings",events:"Search",settings:"Notifications and thresholds",account:"Sign-in details",bad:"Summary"})){
 global.location={hash:"#"+route};
 const html=renderToStaticMarkup(React.createElement(m.exports.default,{token:"private-test-token"}));
 assert.ok(html.includes(marker),route);
 assert.equal(html.match(/aria-current="page"/g).length,1);
 assert.ok(!html.includes("private-test-token"));
}
global.location={hash:"#devices"};
const sample=renderToStaticMarkup(React.createElement(m.exports.default,{preview:true,profile:{sub:"demo"}}));
assert.ok(sample.includes("SIM-02")&&sample.includes("SIM-03")&&!sample.includes("Add a physical device")&&!sample.includes("ESP32-Environment-01"));
process.env.TZ="America/Los_Angeles";
const {hour,shift,availability,summary}=require("./metrics.js");
assert.equal((shift("2026-11-01",1)-shift("2026-11-01",0))/hour,25);
assert.equal((shift("2026-03-08",1)-shift("2026-03-08",0))/hour,23);
assert.equal(availability([],6*hour),"—");
assert.equal(availability(Array.from({length:360},(_,i)=>({t:i*60000})),6*hour),"100.00%");
assert.equal(availability([{t:-60000},{t:0},{t:6*hour-60000}],6*hour),"1.11%");
assert.equal(summary([{temperature:15,humidity:50},{temperature:18,humidity:56}]).temperature.avg,16.5);
console.log("PASS routes, SSR, DST, coverage, averages");
