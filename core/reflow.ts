import assert from 'node:assert/strict';

function section(source:string, first:string, after:string, replacement:string){
 const start=source.indexOf(first);
 const end=source.indexOf(after,start+first.length);
 assert(start>=0 && end>start,first);
 return source.slice(0,start)+replacement+source.slice(end);
}

export function prototype(source:string){
 source=section(source,'  constructor(cols: number) { this.codes','\n}',`  layout?: {count:number};
  constructor(cols:number, view?:Uint32Array) {
    this.codes=view ?? new Uint32Array(cols).fill(32);
  }`);
 source=section(source,'    let scratch = new Uint32Array','    let newCursorAbs','');
 source=section(source,'      if (groupEnd - idx === 1 && totalCells <= cols)', '      let offset = 0;',`      const first = source[idx]!.codes;
      const owner = source[idx]!.layout;
      const span = Math.ceil(totalCells / cols) * cols;
      const base = first.byteOffset;
      let contiguous = base === 0 && owner?.count === groupEnd - idx && span * 4 <= first.buffer.byteLength;
      let position = base;
      for (let g = idx; contiguous && g < groupEnd; g++) {
        const cells = source[g]!.codes;
        contiguous = cells.buffer === first.buffer && cells.byteOffset === position;
        position += cells.byteLength;
      }
      const flat = contiguous
        ? new Uint32Array(first.buffer, base, span)
        : new Uint32Array(totalCells + Math.max(cols, totalCells));
      if (!contiguous) {
        let pos = 0;
        for (let g = idx; g < groupEnd; g++) {
          const cells = source[g]!.codes;
          const take = Math.min(cells.length, totalCells - pos);
          flat.set(cells.subarray(0, take), pos);
          pos += take;
        }
      }
      flat.fill(32, totalCells, span);
      const layout = {count:span / cols};
      let reuse = idx;
      let detached = false;
`);
 source=section(source,'        const nextRow = makeRow(cols);\n        nextRow.wrapped', '        let chunkLen','');
 source=section(source,'        nextRow.codes.set(flat.subarray(offset, offset + chunkLen));','        if (hasCursor',`        if (chunkLen < cols && offset + chunkLen < totalCells) detached = true;
        const view = detached ? new Uint32Array(cols).fill(32) : flat.subarray(offset, offset + cols);
        if (detached) view.set(flat.subarray(offset, offset + chunkLen));
        const nextRow = reuse < groupEnd ? source[reuse++]! : new Row(cols, view);
        nextRow.layout = detached ? undefined : layout;
        nextRow.codes = view;
        nextRow.wrapped = !firstChunk;
        nextRow.needsClear = false;
        nextRow.clearStart = 0;
        firstChunk = false;
`);
 return source;
}
