import assert from 'node:assert/strict';
import {prototype} from './reflow';
import {createHeadless} from '../src/headless';
import {workloads,cols,rows,scrollback} from '../../termlab/bench/workloads';
const work=workloads['resize-reflow']!;
const source=await Bun.file('src/grid.ts').text();
async function build(candidate:boolean,trace:boolean){
 let contents=candidate?prototype(source):source;
 if(trace){
 contents=contents.replace(/constructor\(cols:\s*number[^)]*\) \{ this.codes|constructor\(cols:number, view\?:Uint32Array\) \{/,m=>m.replace('{','{ globalThis.metrics.rows++;'));
 contents=contents.replace(/(flat|nextRow.codes|view|codes)\.set\(([^;]+?\.subarray\([^)]*\))([^)];|[^;]*;)/g,(_,dest,data,tail)=>dest+'.set(globalThis.countCopy('+data+')'+tail);
 }
 const out=await Bun.build({entrypoints:['src/headless.ts'],target:'bun',plugins:[{name:'resize',setup(b){b.onLoad({filter:/grid\.ts$/},()=>({contents,loader:'ts'}))}}]});
 assert(out.success,String(out.logs));
 return (await import(URL.createObjectURL(out.outputs[0]))).createHeadless;
}
const engines=[await build(false,false),await build(true,false)];
const make=f=>f(cols,rows,{maxScrollback:scrollback});
const oracle=make(createHeadless),test=make(engines[1]);
for(const t of [oracle,test])t.feedString(work.input);
for(const [x,y] of work.resizes!){
 for(const t of [oracle,test])t.resize(x,y);
 assert.equal(test.grid.consumeDirty().dirtyAll,oracle.grid.consumeDirty().dirtyAll);
 assert(test.serialize()===oracle.serialize());
}
const samples=[[],[]];
for(let round=0;round<=7;round++)for(const i of round%2?[1,0]:[0,1]){
 const t=make(engines[i]);const cpu=process.cpuUsage();const start=performance.now();t.feedString(work.input);
 const before=process.cpuUsage();const split=performance.now();
 for(const [x,y] of work.resizes!)t.resize(x,y);
 const end=performance.now();const usage=process.cpuUsage();
 const ms=base=>(usage.user+usage.system-base.user-base.system)/1000;
 if(round)samples[i].push({wall:end-start,cpu:ms(cpu),resizeWall:end-split,resizeCpu:ms(before)});
}
globalThis.countCopy=data=>{globalThis.metrics.bytes+=data.byteLength;return data};
for(const i of [0,1]){
 const metrics=globalThis.metrics={rows:0,bytes:0};const t=make(await build(Boolean(i),true));t.feedString(work.input);
 const initial={...metrics};const copies=[];
 for(const [x,y] of work.resizes!){const prev=metrics.bytes;t.resize(x,y);copies.push(metrics.bytes-prev)}
 assert(metrics.rows>0&&metrics.bytes>0);
 const medians=Object.fromEntries(Object.keys(samples[i][0]).map(k=>[k,samples[i].map(s=>s[k]).sort((a,b)=>a-b)[3]]));
 console.log(JSON.stringify({path:i?'logical':'js',metrics,initial,copies,medians,samples:samples[i]}));
}
