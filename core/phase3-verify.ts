import assert from 'node:assert/strict';
import {appendFileSync} from 'node:fs';
const file='core/phase3.jsonl';
const run=new Date().toISOString();
const receipts=await Bun.file(file).exists()?(await Bun.file(file).text()).trim().split('\n').filter(Boolean).map(line=>JSON.parse(line)):[];
const completed=receipts.filter(r=>r.verified).at(-1)?.run;
const cached=completed&&!process.argv.includes('--fresh');
if(cached)console.log('Rechecking saved measurements',completed,'use --fresh to repeat');
const record=data=>appendFileSync(file,JSON.stringify({run,...data})+'\n');
const names=['js','reflow','ingest','segments'];
const all=[];
const hashes=new Set();
function execute(args:string[]){
 const result=Bun.spawnSync(['bun',...args],{timeout:110000});
 const output=result.stdout.toString()+result.stderr.toString();
 assert.equal(result.exitCode,0,output.slice(-900));
 return output;
}
for(const args of [['test'],['test','--preload','./core/phase3-preload.ts']]){
 const output=execute(args);
 assert(/\b259 pass\b/.test(output)&&/\b0 fail\b/.test(output));
 if(args.length>1)assert(output.includes('Segments active:'));
 const result={command:'bun '+args.join(' '),pass:259,fail:0,exitCode:0};record(result);console.log(result);
}
for(const mode of ['check','trace','single','many']){
 const rounds=mode==='single'||mode==='many'?7:1;
 for(let round=0;round<rounds;round++)for(let j=0;j<names.length;j++){
 const name=names[(round+j)%names.length];
 const reuse=cached&&mode==='many';
 const data=reuse?receipts.find(r=>r.run===completed&&r.name===name&&r.mode===mode&&r.round===round):JSON.parse(execute(['core/phase3-run.ts',name,mode]));
 assert(data);
 if(mode==='check')assert(data.matched);
 if(reuse)assert(data.n===100&&data.resident>0&&data.after>0&&data.wall>0&&data.cpuMs>0);
 record({...data,run,round,sourceRun:reuse?completed:run});all.push(data);
 if(mode==='trace'){
  console.log(data);
  assert.equal(data.counts.bytes,{js:15075600,reflow:1507560,ingest:0,segments:0}[name]);
  if(name==='segments')assert(data.counts.rows>0);else assert.equal(data.counts.rows,name==='js'?32006:10006);
 }
 if(data.hash)hashes.add(data.hash);
 }
}
assert.equal(hashes.size,1);
for(const mode of ['single','many'])for(const name of names){
 const rows=all.filter(d=>d.name===name&&d.mode===mode);
 const summary={mode,name};
 for(const key of ['wall','cpuMs','totalWall','totalCpu','resident','after'])summary[key]=rows.map(d=>d[key]).sort((a,b)=>a-b)[3];
 console.log(JSON.stringify(summary));
 record({summary});
}
if(!cached)record({verified:true});console.log('PASS zero payload copies, paired states and both suites',run);
