import {prototype} from './reflow';
import {readFileSync} from 'node:fs';
Bun.plugin({name:'logical-lines',setup(build){
 build.onLoad({filter:/src\/grid\.ts$/},({path})=>{
  console.error('Logical lines active:',path);
  return {loader:'ts',contents:prototype(readFileSync(path,'utf8'))};
 });
}});
