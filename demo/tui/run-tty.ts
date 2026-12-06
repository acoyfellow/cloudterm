import { readFileSync } from 'node:fs';
import { basename } from 'node:path';
import { parseObj, parseStl, type Mesh3D } from './mesh3d.ts';
import { DARK_SCENE_SKIN, startSceneApp } from './scene-app.ts';

let initialMesh: Mesh3D | undefined;
const fileArg = process.argv[2];
if (fileArg) {
  const name = basename(fileArg);
  if (name.toLowerCase().endsWith('.stl')) {
    const raw = readFileSync(fileArg);
    initialMesh = parseStl(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength), name);
  } else {
    initialMesh = parseObj(readFileSync(fileArg, 'utf8'), name);
  }
}

const handle = startSceneApp({ initialMesh, skin: DARK_SCENE_SKIN, allowQuit: true });
await handle.app.done();
