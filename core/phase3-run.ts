import {segments} from './segments';
import assert from 'node:assert/strict';
import {prototype} from './reflow';
import {ingest} from './ingest';
import {workloads,cols,rows,scrollback} from '../../termlab/bench/workloads';
import {createHeadless} from '../src/headless';
const work=workloads['resize-reflow']!;
const [name,mode]=process.argv.slice(2);
const original=await Bun.file('src/grid.ts').text();
const grid=name==='js'?original:name==='reflow'?prototype(original):name==='ingest'?ingest(original):segments(original);
const counts={rows:0,explicit:0,bytes:0};
globalThis.track=(value,kind)=>{
 counts.explicit++;
 if(kind==='Row')counts.rows++;
 return value;
};
globalThis.payload=value=>{counts.bytes+=value.byteLength;return value};
async function instrument(text:string){
 text=text.replace('const cells=new Uint32Array(this.width);','globalThis.metrics.bytes+=4*this.width;const cells=new Uint32Array(this.width);');
 const ts=await import('typescript');
 const file=ts.createSourceFile('input.ts',text,ts.ScriptTarget.Latest,true);
 const edits=[];
 function wrap(node,fn,suffix=''){
  edits.push([node.getStart(file),fn+'('],[node.end,suffix+')']);
 }
 function visit(node){
  if(ts.isNewExpression(node))wrap(node,'globalThis.track',','+JSON.stringify(node.expression.getText(file)));
  if(ts.isArrayLiteralExpression(node)||ts.isObjectLiteralExpression(node))wrap(node,'globalThis.track');
  if(ts.isCallExpression(node)&&ts.isPropertyAccessExpression(node.expression)){
   const method=node.expression.name.text;
   if(['subarray','slice','map','filter','concat'].includes(method)||node.expression.getText(file)==='Array.from')wrap(node,'globalThis.track');
   if(method==='set'&&['flat','nextRow.codes','view','codes'].includes(node.expression.expression.getText(file)))wrap(node.arguments[0],'globalThis.payload');
  }
  ts.forEachChild(node,visit);
 }
 visit(file);
 for(const [at,s] of edits.sort((a,b)=>b[0]-a[0]))text=text.slice(0,at)+s+text.slice(at);
 return text;
}
const build=await Bun.build({entrypoints:['src/headless.ts'],target:'bun',plugins:[{name:'phase2',setup(b){b.onLoad({filter:/src\/.*\.ts$/},async({path})=>{
 const text=path.endsWith('/grid.ts')?grid:await Bun.file(path).text();
 return {loader:'ts',contents:mode==='trace'?await instrument(text):text};
})}}]});
if(!build.success)throw Error(build.logs.join('\n'));
const factory=(await import(URL.createObjectURL(build.outputs[0]))).createHeadless;
const make=(f=factory)=>f(cols,rows,{maxScrollback:scrollback});
function resize(terms){for(const [x,y] of work.resizes!)for(const t of terms)t.resize(x,y)}
if(mode==='trace'){
 Object.assign(counts,{rows:0,explicit:0,bytes:0});
 const t=make();t.feedString(work.input);
 const initial={...counts},copies=[];
 for(const [x,y] of work.resizes!){const prev=counts.bytes;t.resize(x,y);copies.push(counts.bytes-prev)}
 console.log(JSON.stringify({name,mode,initial,counts,copies}));
}else if(mode==='check'){
 const ref=make(createHeadless),t=make();
 const check=()=>{assert.deepEqual(t.grid.consumeDirty(),ref.grid.consumeDirty());assert(t.serialize()===ref.serialize())};
 for(const text of [work.input,'界🙂'.repeat(220)+'\r\n','abc\r\n'.repeat(300),'z'.repeat(16000)+'\r\n']){
 for(const engine of [ref,t])engine.feedString(text);
 check();
 for(const [x,y] of work.resizes!){ref.resize(x,y);t.resize(x,y);check()}
 }
 console.log(JSON.stringify({name,mode,matched:true}));
}else{
 const n=mode==='many'?100:1;
 const warm=make();warm.feedString(work.input);resize([warm]);
 Bun.gc(true);
 const rss=()=>process.memoryUsage().rss;
 const base=rss();
 const cpu=process.cpuUsage();const start=performance.now();
 const terms=Array.from({length:n},()=>make());
 for(const t of terms)t.feedString(work.input);
 const split=performance.now();const middle=process.cpuUsage();
 if(n>1)Bun.gc(true);
 const resident=n>1?rss()-base:null;
 const resizeCpu=process.cpuUsage();const before=performance.now();
 resize(terms);
 const wall=performance.now()-before;const used=process.cpuUsage(resizeCpu);
 if(n>1)Bun.gc(true);
 const after=n>1?rss()-base:null;
 const expected=terms[0].serialize();
 for(const t of terms)assert(t.serialize()===expected);
 const cpuMs=(used.user+used.system)/1000;
 console.log(JSON.stringify({name,mode,n,resident,after,wall,cpuMs,totalWall:split-start+wall,totalCpu:(middle.user+middle.system-cpu.user-cpu.system)/1000+cpuMs,hash:String(Bun.hash(expected))}));
}
