import type { TerminalInput, TerminalOutput } from 'tui';
import { mount, type Theme } from '../../src/index.ts';
import { MediaSampler } from './media.ts';
import { parseObj, parseStl } from './mesh3d.ts';
import { DARK_SCENE_SKIN, LIGHT_SCENE_SKIN, startSceneApp } from './scene-app.ts';

const g = globalThis as unknown as {
  process?: Record<string, unknown>;
  setImmediate?: (fn: (...args: unknown[]) => void, ...args: unknown[]) => ReturnType<typeof setTimeout>;
  clearImmediate?: (id: ReturnType<typeof setTimeout>) => void;
};
if (!g.process) {
  g.process = {
    env: { COLORTERM: 'truecolor', TERM: 'xterm-256color' },
    on() {},
    off() {},
    exit() {},
    stderr: { write() {} },
  };
}
if (!g.setImmediate) {
  g.setImmediate = (fn, ...args) => setTimeout(fn, 0, ...args);
  g.clearImmediate = (id) => clearTimeout(id);
}

type SkinId = 'horizon' | 'paper' | 'dusk' | 'phosphor';

const SKINS: Record<SkinId, { art: string; dark: boolean; theme: Partial<Theme> }> = {
  horizon: {
    art: '/brand/art/skin-horizon.jpg',
    dark: false,
    theme: {
      background: 'transparent',
      foreground: '#1e2544',
      cursor: '#b87654',
      cursorStyle: 'bar',
      fontFamily: "'IBM Plex Mono', ui-monospace, monospace",
      fontSize: 13,
      lineHeight: 1.25,
      selection: 'rgba(184, 118, 84, 0.24)',
      palette: [
        '#1e2544', '#b84b44', '#1d7a64', '#a56728',
        '#3d5da8', '#845096', '#21788a', '#dce3f2',
        '#697598', '#cf5f57', '#279177', '#c27e35',
        '#5376c6', '#9f68b2', '#2d93a8', '#f7f8fc',
      ],
    },
  },
  paper: {
    art: '/brand/art/skin-paper.jpg',
    dark: false,
    theme: {
      background: 'transparent',
      foreground: '#1f1b16',
      cursor: '#c84b31',
      cursorStyle: 'block',
      fontFamily: "'IBM Plex Mono', ui-monospace, monospace",
      fontSize: 13,
      lineHeight: 1.25,
      selection: 'rgba(200, 75, 49, 0.2)',
      palette: [
        '#1f1b16', '#b83c26', '#25704a', '#9c6718',
        '#2b5899', '#7f4488', '#1f707a', '#e6dfd3',
        '#72695e', '#d64f36', '#318a5c', '#ba7e24',
        '#3a6cb8', '#9958a3', '#2a8a96', '#faf7f0',
      ],
    },
  },
  dusk: {
    art: '/brand/art/skin-dusk.jpg',
    dark: true,
    theme: {
      background: 'transparent',
      foreground: '#eef1fb',
      cursor: '#e29d63',
      cursorStyle: 'block',
      fontFamily: "'IBM Plex Mono', ui-monospace, monospace",
      fontSize: 13,
      lineHeight: 1.25,
      selection: 'rgba(226, 157, 99, 0.28)',
      palette: [
        '#1d233d', '#f07474', '#4dd4a9', '#e8b366',
        '#7ea8ff', '#cf8cf0', '#63cde0', '#dde3f5',
        '#7b86ab', '#ff8f8f', '#6be5bd', '#f7c97e',
        '#9ec0ff', '#e0a8ff', '#84dff0', '#ffffff',
      ],
    },
  },
  phosphor: {
    art: '/brand/art/skin-phosphor.jpg',
    dark: true,
    theme: {
      background: 'transparent',
      foreground: '#e4ebf2',
      cursor: '#7cc4ff',
      cursorStyle: 'block',
      fontFamily: "'IBM Plex Mono', ui-monospace, monospace",
      fontSize: 13,
      lineHeight: 1.25,
      selection: 'rgba(124, 196, 255, 0.28)',
      palette: [
        '#151c24', '#f26d6d', '#4fd6a0', '#e6c267',
        '#69a8ff', '#c985f2', '#52d1e0', '#d8e2ec',
        '#6b7b8c', '#ff8c8c', '#6de8b7', '#f5d782',
        '#8cc0ff', '#dca3ff', '#78e3f0', '#ffffff',
      ],
    },
  },
};

const isSkin = (v: string | null): v is SkinId =>
  v === 'horizon' || v === 'paper' || v === 'dusk' || v === 'phosphor';

const params = new URLSearchParams(location.search);
const ssrSkin = document.documentElement.dataset.skin ?? null;
let activeSkin: SkinId = isSkin(params.get('skin'))
  ? (params.get('skin') as SkinId)
  : isSkin(ssrSkin)
    ? ssrSkin
    : 'horizon';

const backdrop = document.getElementById('backdrop-art') as HTMLDivElement;
const host = document.getElementById('tui-term') as HTMLDivElement;
const dropOverlay = document.getElementById('drop-overlay') as HTMLDivElement;
const fileInput = document.getElementById('mesh-file') as HTMLInputElement;
const uploadBtn = document.getElementById('upload-btn') as HTMLButtonElement;
const camBtn = document.getElementById('cam-btn') as HTMLButtonElement;
const orbBtns = [...document.querySelectorAll<HTMLButtonElement>('[data-skin-btn]')];

function applySkinChrome(id: SkinId): void {
  activeSkin = id;
  document.documentElement.dataset.skin = id;
  backdrop.style.backgroundImage = `url('${SKINS[id].art}')`;
  localStorage.setItem('cloudterm:skin', id);
  for (const b of orbBtns) b.classList.toggle('active', b.dataset.skinBtn === id);
}

applySkinChrome(activeSkin);

const dataListeners = new Set<(chunk: Uint8Array) => void>();
const resizeListeners = new Set<() => void>();
let curCols = 80;
let curRows = 24;
let cachedSpans = 0;

const term = await mount(host, {
  theme: SKINS[activeSkin].theme,
  onData(bytes) {
    for (const fn of dataListeners) fn(bytes);
  },
  onResize(cols, rows) {
    curCols = cols;
    curRows = rows;
    for (const fn of resizeListeners) fn();
  },
});

curCols = term.cols;
curRows = term.rows;

const tuiInput: TerminalInput = {
  isTTY: true,
  setRawMode() {},
  on(_ev, fn) { dataListeners.add(fn); },
  off(_ev, fn) { dataListeners.delete(fn); },
  removeListener(_ev, fn) { dataListeners.delete(fn); },
  write(bytes) { term.write(bytes); },
  resume() {},
  pause() {},
};

const tuiOutput: TerminalOutput = {
  isTTY: true,
  get columns() { return curCols; },
  get rows() { return curRows; },
  write(bytes) { term.write(bytes); },
  on(_ev, fn) { resizeListeners.add(fn); },
  off(_ev, fn) { resizeListeners.delete(fn); },
  removeListener(_ev, fn) { resizeListeners.delete(fn); },
};

const media = new MediaSampler();

const toggleCam = () => {
  if (media.active && media.mirror) {
    media.stop();
    camBtn.classList.remove('active');
    return;
  }
  void media.startWebcam().then((ok) => {
    camBtn.classList.toggle('active', ok);
    if (ok) scene.setScene('earth');
    term.focus();
  });
};

const scene = startSceneApp({
  input: tuiInput,
  output: tuiOutput,
  skin: SKINS[activeSkin].dark ? DARK_SCENE_SKIN : LIGHT_SCENE_SKIN,
  media,
  getSpanCount: () => cachedSpans,
  onToggleCam: toggleCam,
});

setInterval(() => {
  cachedSpans = host.querySelectorAll('.cloudterm-line span').length;
}, 500);

async function handleFile(file: File): Promise<void> {
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.stl')) {
    media.stop();
    camBtn.classList.remove('active');
    scene.loadMesh(parseStl(await file.arrayBuffer(), file.name));
  } else if (lower.endsWith('.obj')) {
    media.stop();
    camBtn.classList.remove('active');
    scene.loadMesh(parseObj(await file.text(), file.name));
  } else if (file.type.startsWith('video/') || file.type.startsWith('image/')) {
    const ok = await media.loadFile(file);
    camBtn.classList.remove('active');
    if (ok) scene.setScene('earth');
  }
  term.focus();
}

uploadBtn.onclick = () => fileInput.click();
camBtn.onclick = toggleCam;
fileInput.onchange = () => {
  const f = fileInput.files?.[0];
  if (f) void handleFile(f);
  fileInput.value = '';
};

let dragDepth = 0;
window.addEventListener('dragenter', (e) => {
  e.preventDefault();
  dragDepth++;
  dropOverlay.classList.add('open');
});
window.addEventListener('dragover', (e) => {
  e.preventDefault();
});
window.addEventListener('dragleave', () => {
  dragDepth = Math.max(0, dragDepth - 1);
  if (dragDepth === 0) dropOverlay.classList.remove('open');
});
window.addEventListener('drop', (e) => {
  e.preventDefault();
  dragDepth = 0;
  dropOverlay.classList.remove('open');
  const f = e.dataTransfer?.files?.[0];
  if (f) void handleFile(f);
});

for (const b of orbBtns) {
  b.onclick = () => {
    const id = b.dataset.skinBtn ?? null;
    if (!isSkin(id)) return;
    applySkinChrome(id);
    term.setTheme(SKINS[id].theme);
    scene.setSkin(SKINS[id].dark ? DARK_SCENE_SKIN : LIGHT_SCENE_SKIN);
    term.focus();
  };
}
