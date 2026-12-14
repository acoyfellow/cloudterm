import {ingest} from './ingest';
Bun.plugin({name:'logical-ingest',setup(build){
 build.onLoad({filter:/src\/grid\.ts$/},async({path})=>{
  console.error('Ingest active:',path);
  return {loader:'ts',contents:ingest(await Bun.file(path).text())};
 });
}});
