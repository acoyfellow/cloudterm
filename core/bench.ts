import assert from 'node:assert/strict';
import {createHeadless} from '../src/headless';
import {cols,rows,scrollback,workloads} from '../../termlab/bench/workloads';
const source=await Bun.file('src/grid.ts').text();
function replace(text:string,key:string,value:string){
 assert.equal(text.split(key).length,2,key);
 return text.replace(key,value);
}
const shift='this.dirtyRows.copyWithin(0, 1);\n      this.dirtyRows[this.rows - 1] = 0;';
function rotate(text:string){
 text=replace(text,'private dirtyRows: Uint32Array;', 'private origin=0; private dirtyRows: Uint32Array;');
 text=replace(text,shift,'if(++this.origin===this.rows)this.origin=0; this.dirtyRows[this.origin===0?this.rows-1:this.origin-1]=0;');
 text=replace(text,'this.dirtyRows[screenRow]','this.dirtyRows[(this.origin+screenRow)%this.rows]');
 text=replace(text,'this.dirtyRows[row]','this.dirtyRows[(this.origin+row)%this.rows]');
 return replace(text,'this.dirtyRows = new Uint32Array(rows);','this.origin=0; this.dirtyRows = new Uint32Array(rows);');
}
async function build(ring:boolean,trace:boolean){
 let text=ring?rotate(source):source;
 if(trace){
 text=replace(text,'this.codes = new Uint32Array(cols);','globalThis.stats.alloc++; this.codes = new Uint32Array(cols);');
 text=replace(text,ring?'if(++this.origin':shift,'globalThis.stats.scroll++; '+(ring?'if(++this.origin':shift));
 text=replace(text,'if (this.cursorRow < this.rows - 1) {','globalThis.stats.branch++; if (this.cursorRow < this.rows - 1) {');
 if(!ring)text=replace(text,shift,'globalThis.stats.bytes+=4*(this.rows-1);'+shift);
 }
 const result=await Bun.build({entrypoints:['src/headless.ts'],target:'bun',plugins:[{name:'grid',setup(b){b.onLoad({filter:/grid\.ts$/},()=>({contents:text,loader:'ts'}))}}]});
 assert(result.success);
 const url=URL.createObjectURL(result.outputs[0]);
 try{return (await import(url)).createHeadless}finally{URL.revokeObjectURL(url)}
}
const engines=[await build(false,false),await build(true,false)];
const traced=[await build(false,true),await build(true,true)];
const median=(xs:number[])=>xs.sort((a,b)=>a-b)[3];
for(const w of Object.values(workloads)){
 const chunks=w.chunks??[w.input];
 const make=f=>f(cols,rows,{maxScrollback:scrollback});
 const reference=make(createHeadless),candidate=make(engines[1]);
 const check=()=>{
 assert.deepEqual(candidate.grid.consumeDirty(),reference.grid.consumeDirty());
 assert(candidate.serialize()===reference.serialize(),w.id);
 };
 for(const chunk of chunks){reference.feedString(chunk);candidate.feedString(chunk);check()}
 for(const [x,y] of w.resizes??[]){reference.resize(x,y);candidate.resize(x,y);check()}
 function replay(term){for(const chunk of chunks)term.feedString(chunk);for(const [x,y] of w.resizes??[])term.resize(x,y)}
 const samples=[[],[]];
 for(let round=0;round<=7;round++)for(const i of round%2?[1,0]:[0,1]){
 const term=make(engines[i]);const cpu=process.cpuUsage();const start=performance.now();replay(term);
 const wall=performance.now()-start;const used=process.cpuUsage(cpu);
 if(round)samples[i].push({wall,cpu:(used.user+used.system)/1000});
 }
 for(const i of [0,1]){
 const stats=globalThis.stats={alloc:0,bytes:0,branch:0,scroll:0};replay(make(traced[i]));
 const wall=median(samples[i].map(s=>s.wall));
 console.log(JSON.stringify({id:w.id,path:i?'ring':'js',wall,cpu:median(samples[i].map(s=>s.cpu)),...stats,logicalMBps:stats.bytes/wall/1000,samples:samples[i]}));
 }
}
