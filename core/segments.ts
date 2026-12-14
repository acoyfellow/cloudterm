import assert from 'node:assert/strict';
export function segments(source:string){
 const start=source.indexOf('export class Row {');
 const end=source.indexOf('export function makeRow',start);
 assert(start>0&&end>start);
 const row=`class LogicalLine {
  parts:Uint32Array[]=[];
  constructor(public stride:number){}
  at(i:number){return this.parts[Math.floor(i/this.stride)]?.[i%this.stride]??32}
}
export class Row {
  needsClear=false;
  clearStart=0;
  wrapped=false;
  line?:LogicalLine;
  offset=0;
  private storage?:Uint32Array;
  constructor(public width:number){if(width)this.storage=new Uint32Array(width).fill(32)}
  get codes():Uint32Array{
    if(this.storage)return this.storage;
    const cells=new Uint32Array(this.width);
    for(let i=0;i<this.width;i++)cells[i]=this.line!.at(this.offset+i);
    this.codes=cells;
    return cells;
  }
  set codes(value:Uint32Array){this.storage=value;this.width=value.length;this.line=undefined;this.offset=0}
  lengthUsed(){
    let n=this.needsClear?this.clearStart:this.width;
    while(n>0&&(this.storage?this.storage[n-1]:this.line!.at(this.offset+n-1))===32)n--;
    return n;
  }
  attach(previous:Row){
    if(previous===this||this.line||!this.storage||!previous.storage||previous.width!==this.width)return;
    let line=previous.line;
    if(!line){line=previous.line=new LogicalLine(this.width);line.parts.push(previous.storage)}
    if(previous.offset+this.width!==line.parts.length*line.stride)return;
    this.line=line;this.offset=previous.offset+this.width;line.parts.push(this.storage);
  }
  bind(line:LogicalLine,offset:number,width:number){
    this.storage=undefined;this.line=line;this.offset=offset;this.width=width;
    this.wrapped=offset!==0;this.needsClear=false;this.clearStart=0;
  }
}
`;
 let text=source.slice(0,start)+row+source.slice(end);
 text=text.replace('private wrapToNextLine(): void {','private wrapToNextLine(): void { const previous=this.rowsData[this.cursorRow];').replace('if (row) row.wrapped = true;','if(row){row.wrapped=true;if(previous)row.attach(previous)}');
 text=text.slice(0,text.indexOf('  private trimmedRowLen('))+`  private trimmedRowLen(row:Row){return row.lengthUsed()}
  private spare:Row[]=[];
`+text.slice(text.indexOf('  private reflowMain('));
 return text.replace('      let logicalCursor = 0;',`      const first=source[idx]!;
      const last=source[groupEnd-1]!;
      const line=first.line;
      if(line && first.offset===0 && !hasCursor && line.parts.length*line.stride <= (groupEnd-idx)*first.width+line.stride){
        let valid=true;
        for(let g=idx;g<groupEnd;g++){
          const r=source[g]!;
          if(r.line!==line||r.offset!==(g-idx)*first.width||r.needsClear){valid=false;break}
        }
        const size=(groupEnd-idx-1)*first.width+last.lengthUsed();
        for(let i=cols;valid&&i<size;i+=cols)if((line.at(i)&CHAR_MASK)===CONTINUATION)valid=false;
        if(valid && size>0 && size<=line.parts.length*line.stride){
          let g=idx;
          for(let offset=0;offset<size;offset+=cols){
            const r=g<groupEnd?source[g++]!:this.spare.pop()??new Row(0);
            r.bind(line,offset,cols);out.push(r);
          }
          while(g<groupEnd){const r=source[g++]!;r.line=undefined;this.spare.push(r)}
          idx=groupEnd;continue;
        }
      }
      let logicalCursor = 0;`);
}
