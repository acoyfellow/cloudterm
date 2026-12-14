import {segments} from './segments';
Bun.plugin({name:'logical-segments',setup(build){
 build.onLoad({filter:/src\/grid\.ts$/},async({path})=>{
  console.error('Segments active:',path);
  return {loader:'ts',contents:segments(await Bun.file(path).text())};
 });
}});
