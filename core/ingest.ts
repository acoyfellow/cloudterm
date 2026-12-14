import {prototype} from './reflow';
import assert from 'node:assert/strict';

export function ingest(source:string){
 const grid=prototype(source);
 const result=grid.replace('  codes: Uint32Array;',`  private cells?: Uint32Array;
  private reserve?: Uint32Array;
  get codes(): Uint32Array {
    if (!this.cells) {
      const storage = new Uint32Array(this.width * 3).fill(32);
      this.cells = storage.subarray(0,this.width);
      this.reserve = storage.subarray(this.width,2*this.width);
    }
    return this.cells;
  }
  set codes(value:Uint32Array){
    this.cells=value;
    this.reserve=undefined;
  }
  continueInto(next:Row,width:number){
    if (!this.reserve || this.reserve.length!==width || this===next) return;
    if (next.cells && !(next.needsClear && next.clearStart===0)) {
      for (const code of next.cells) if (code!==32) return;
    }
    next.codes=this.reserve;
    this.reserve=undefined;
    this.layout=next.layout={count:2};
  }`)
 .replace('constructor(cols:number, view?:Uint32Array) {\n    this.codes=view ?? new Uint32Array(cols).fill(32);','constructor(private width:number, view?:Uint32Array) {\n    this.cells=view;')
 .replace('private wrapToNextLine(): void {','private wrapToNextLine(): void {\n    const prior=this.rowsData[this.cursorRow];')
 .replace('if (row) row.wrapped = true;',`if (row) {
      prior?.continueInto(row,this.cols);
      row.wrapped=true;
    }`);
 assert(result.includes('this.cells=view;') && result.includes('prior?.continueInto') && result.includes('private reserve'));
 return result;
}
