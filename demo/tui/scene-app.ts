import {
  runApp,
  setCell,
  split,
  text,
  type Frame,
  type Key,
  type TerminalInput,
  type TerminalOutput,
} from 'tui';
import { EMPTY_PIXEL, renderEarth, type GlobeTheme } from './earth.ts';
import { FluidSim } from './fluid.ts';
import { MazeGame } from './maze.ts';
import {
  createKnotMesh,
  createTorusMesh,
  ensureBuffers,
  rasterizeMesh,
  type Mesh3D,
  type Palette3D,
  type RasterBuffers,
} from './mesh3d.ts';
import { renderMandelbulb, renderRaymarch } from './raymarch.ts';

export type SceneKind = 'fluid' | 'raymarch' | 'bulb' | 'maze' | 'earth' | 'fry' | 'custom';
export type RenderStyle = 'blocks' | 'ascii';

export interface SceneSkin {
  dark: boolean;
  globe: GlobeTheme;
  mesh: Palette3D;
}

export const LIGHT_SCENE_SKIN: SceneSkin = {
  dark: false,
  globe: {
    dark: false,
    bgTop: [228, 234, 246],
    bgBot: [242, 235, 239],
    ocean: [134, 162, 212],
    land: [46, 61, 108],
    rim: [176, 198, 236],
    beacon: [224, 114, 62],
    arc: [204, 118, 72],
  },
  mesh: {
    bgTop: [228, 234, 246],
    bgBot: [242, 235, 239],
    base: [198, 128, 92],
    shadow: [42, 54, 96],
    accent: [232, 160, 118],
  },
};

export const DARK_SCENE_SKIN: SceneSkin = {
  dark: true,
  globe: {
    dark: true,
    bgTop: [14, 18, 34],
    bgBot: [24, 22, 42],
    ocean: [26, 44, 82],
    land: [92, 148, 214],
    rim: [112, 168, 255],
    beacon: [255, 168, 86],
    arc: [246, 130, 31],
  },
  mesh: {
    bgTop: [14, 18, 34],
    bgBot: [24, 22, 42],
    base: [226, 157, 99],
    shadow: [38, 46, 86],
    accent: [124, 196, 255],
  },
};

export interface MediaSource {
  readonly active: boolean;
  readonly label: string;
  sampleInto(buf: RasterBuffers, emptyPixel: number): boolean;
}

export interface StartSceneOptions {
  input?: TerminalInput;
  output?: TerminalOutput;
  initialMesh?: Mesh3D;
  initialScene?: SceneKind;
  skin?: SceneSkin;
  allowQuit?: boolean;
  media?: MediaSource;
  getSpanCount?: () => number;
  onToggleCam?: () => void;
  onExit?: () => void;
}

const ASCII_RAMP = ' .:-=+*#%@';

function packRgb(r: number, g: number, b: number): number {
  return ((r & 255) << 16) | ((g & 255) << 8) | (b & 255);
}

function renderFry(buf: RasterBuffers, frameCount: number): void {
  const { w, h, color, lum } = buf;
  let s = ((frameCount * 1664525 + 1013904223) >>> 0) || 1;
  const phase = frameCount * 7;
  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      s ^= s << 13;
      s ^= s >>> 17;
      s ^= s << 5;
      const r = ((x * 5 + phase + (s & 31)) & 255);
      const g = ((y * 7 - phase + ((s >>> 8) & 31)) & 255);
      const b = (((x ^ y) * 9 + phase + ((s >>> 16) & 31)) & 255);
      color[row + x] = packRgb(r, g, b);
      lum[row + x] = ((r + g + b) / 765);
    }
  }
}

export function startSceneApp(opts: StartSceneOptions = {}) {
  let scene: SceneKind = opts.initialMesh ? 'custom' : (opts.initialScene ?? 'fluid');
  let style: RenderStyle = 'blocks';
  let skin: SceneSkin = opts.skin ?? DARK_SCENE_SKIN;
  const torus = createTorusMesh();
  const knot = createKnotMesh();
  const fluid = new FluidSim();
  const maze = new MazeGame();
  let customMesh: Mesh3D | null = opts.initialMesh ?? null;

  let yaw = 0.55;
  let pitch = 0.34;
  let zoom = 1.0;
  let paused = false;
  let dragging = false;
  let lastMx = 0;
  let lastMy = 0;
  let lastStageW = 80;
  let lastStageH = 24;
  let buffers: RasterBuffers | null = null;
  let elapsed = 0;
  let frameNo = 0;
  let smoothFrameMs = 0;

  const sceneLabel = (): string => {
    if (scene === 'fluid') return 'fluid · type to melt text';
    if (scene === 'raymarch') return 'sdf raymarch · shadows + mirror';
    if (scene === 'bulb') return 'mandelbulb 3d fractal';
    if (scene === 'maze') return '3d raycaster · wasd + drag';
    if (scene === 'earth') return opts.media?.active ? opts.media.label : 'earth · 12 edge pops';
    if (scene === 'fry') return 'fry · 100% unique truecolor/frame';
    if (scene === 'custom' && customMesh) {
      return `${customMesh.name} (${Math.floor(customMesh.tris.length / 3)} tris)`;
    }
    return scene;
  };

  const app = runApp({
    input: opts.input,
    output: opts.output,
    colors: 'truecolor',
    mouse: true,
    fps: 60,
    view(frame: Frame) {
      const t0 = performance.now();
      frameNo++;
      const dt = Math.min(0.08, (frame.delta || 33) / 1000);
      if (!paused) {
        elapsed += dt;
        if (!dragging && (scene === 'raymarch' || scene === 'bulb' || scene === 'earth' || scene === 'custom')) {
          yaw += dt * 0.42;
        }
      }

      const [stageRect, footerRect] = split(frame.rect, 'rows', [-1, 1]);
      if (!stageRect || !footerRect) return;

      lastStageW = Math.max(2, stageRect.columns);
      lastStageH = Math.max(2, stageRect.rows);
      const pw = lastStageW;
      const ph = lastStageH * 2;
      buffers = ensureBuffers(buffers, pw, ph);

      if (scene === 'fluid') {
        fluid.ensure(pw, ph);
        if (!paused) fluid.step(Math.max(0.016, dt * 1.6), elapsed);
        fluid.renderTo(buffers, EMPTY_PIXEL, skin.dark);
      } else if (scene === 'raymarch') {
        renderRaymarch(buffers, yaw, pitch, zoom, elapsed, skin.dark, EMPTY_PIXEL);
      } else if (scene === 'bulb') {
        renderMandelbulb(buffers, yaw, pitch, zoom, skin.dark, EMPTY_PIXEL);
      } else if (scene === 'maze') {
        maze.renderTo(buffers, elapsed, skin.dark);
      } else if (scene === 'earth') {
        if (!opts.media?.active || !opts.media.sampleInto(buffers, EMPTY_PIXEL)) {
          renderEarth(buffers, yaw, pitch, zoom, elapsed, skin.globe);
        }
      } else if (scene === 'fry') {
        renderFry(buffers, frameNo);
      } else {
        const mesh = customMesh ?? (frameNo % 2 === 0 ? torus : knot);
        rasterizeMesh(mesh, buffers, yaw, pitch, zoom, skin.mesh);
      }

      const cellsTotal = stageRect.columns * stageRect.rows;
      if (style === 'blocks') {
        const colBuf = buffers.color;
        for (let row = 0; row < stageRect.rows; row++) {
          const topOff = row * 2 * pw;
          const botOff = (row * 2 + 1) * pw;
          const dy = stageRect.y + row;
          for (let col = 0; col < stageRect.columns; col++) {
            const top = colBuf[topOff + col]!;
            const bot = colBuf[botOff + col]!;
            if (top === EMPTY_PIXEL && bot === EMPTY_PIXEL) continue;
            const dx = stageRect.x + col;
            if (top !== EMPTY_PIXEL && bot !== EMPTY_PIXEL) {
              setCell(frame.cells, dx, dy, 0x2580, frame.styles.rgb(top, bot));
            } else if (top !== EMPTY_PIXEL) {
              const hex = ('#' + top.toString(16).padStart(6, '0')) as `#${string}`;
              setCell(frame.cells, dx, dy, 0x2580, frame.styles.style({ fg: hex }));
            } else {
              const hex = ('#' + bot.toString(16).padStart(6, '0')) as `#${string}`;
              setCell(frame.cells, dx, dy, 0x2584, frame.styles.style({ fg: hex }));
            }
          }
        }
      } else {
        const colBuf = buffers.color;
        const lumBuf = buffers.lum;
        for (let row = 0; row < stageRect.rows; row++) {
          const py = row * 2;
          for (let col = 0; col < stageRect.columns; col++) {
            const idx = py * pw + col;
            const l = lumBuf[idx] ?? 0;
            if (l <= 0.01) continue;
            const ci = Math.min(ASCII_RAMP.length - 1, Math.max(1, Math.floor(l * ASCII_RAMP.length)));
            const ch = ASCII_RAMP.charCodeAt(ci);
            const hex = ('#' + (colBuf[idx] ?? 0).toString(16).padStart(6, '0')) as `#${string}`;
            setCell(frame.cells, stageRect.x + col, stageRect.y + row, ch, frame.styles.style({ fg: hex }));
          }
        }
      }

      const frameMs = performance.now() - t0;
      smoothFrameMs = smoothFrameMs === 0 ? frameMs : smoothFrameMs * 0.85 + frameMs * 0.15;
      const spans = opts.getSpanCount ? opts.getSpanCount() : 0;
      const kcells = Math.round((cellsTotal * frame.fps) / 1000);
      const perf = `${frame.fps} fps · ${smoothFrameMs.toFixed(1)}ms` + (spans ? ` · ${spans} spans` : '') + ` · ${kcells}k cells/s`;
      const status = `${sceneLabel()} · ${perf}`;
      const hints = '1 fluid · 2 sdf · 3 bulb · 4 maze · 5 earth/cam · 6 fry · m style';
      text(frame, footerRect.x, footerRect.y, status, { fg: 6, bold: true }, footerRect);
      if (footerRect.columns - status.length - hints.length >= 2) {
        text(frame, footerRect.x + footerRect.columns - hints.length, footerRect.y, hints, { fg: 8 }, footerRect);
      }
    },
    keys(key: Key) {
      if (key.mouse) {
        if (scene === 'fluid') {
          const nx = key.mouse.x / Math.max(1, lastStageW);
          const ny = key.mouse.y / Math.max(1, lastStageH);
          const dx = dragging ? key.mouse.x - lastMx : 0;
          const dy = dragging ? key.mouse.y - lastMy : 0;
          if (key.mouse.action === 'down') dragging = true;
          else if (key.mouse.action === 'up') dragging = false;
          if (key.mouse.action === 'drag' || key.mouse.action === 'move' || key.mouse.action === 'down') {
            fluid.splat(nx, ny, Math.max(-5, Math.min(5, dx || 0.8)), Math.max(-5, Math.min(5, dy || -0.8)));
          }
          lastMx = key.mouse.x;
          lastMy = key.mouse.y;
          return true;
        }
        if (key.mouse.action === 'down' && key.mouse.button === 'left') {
          dragging = true;
          lastMx = key.mouse.x;
          lastMy = key.mouse.y;
          return true;
        }
        if (key.mouse.action === 'drag' && dragging) {
          const dx = key.mouse.x - lastMx;
          const dy = key.mouse.y - lastMy;
          lastMx = key.mouse.x;
          lastMy = key.mouse.y;
          if (scene === 'maze') {
            maze.turn(dx * 0.05);
          } else {
            yaw += dx * 0.06;
            pitch = Math.max(-1.25, Math.min(1.25, pitch + dy * 0.08));
          }
          return true;
        }
        if (key.mouse.action === 'up') {
          dragging = false;
          return true;
        }
        if (key.mouse.action === 'scroll-up') {
          zoom = Math.min(2.6, zoom * 1.1);
          return true;
        }
        if (key.mouse.action === 'scroll-down') {
          zoom = Math.max(0.45, zoom / 1.1);
          return true;
        }
        return false;
      }

      if (!key.ctrl && !key.alt) {
        if (key.base === '1') { scene = 'fluid'; return true; }
        if (key.base === '2') { scene = 'raymarch'; return true; }
        if (key.base === '3') { scene = 'bulb'; return true; }
        if (key.base === '4') { scene = 'maze'; return true; }
        if (key.base === '5') { scene = 'earth'; return true; }
        if (key.base === '6') { scene = 'fry'; return true; }

        if (scene === 'fluid' && key.name === 'char' && key.text.length === 1) {
          fluid.stampChar(key.text);
          return true;
        }

        if (scene === 'maze') {
          if (key.base === 'w' || key.name === 'up') { maze.move(0.28, 0); return true; }
          if (key.base === 's' || key.name === 'down') { maze.move(-0.28, 0); return true; }
          if (key.base === 'a') { maze.move(0, -0.24); return true; }
          if (key.base === 'd') { maze.move(0, 0.24); return true; }
          if (key.name === 'left') { maze.turn(-0.14); return true; }
          if (key.name === 'right') { maze.turn(0.14); return true; }
        }

        if (key.base === 'm') { style = style === 'blocks' ? 'ascii' : 'blocks'; return true; }
        if (key.base === 'c' && opts.onToggleCam) {
          scene = 'earth';
          opts.onToggleCam();
          return true;
        }
        if (key.base === 'r') { yaw = 0.55; pitch = 0.34; zoom = 1.0; return true; }
        if (key.base === 'space') { paused = !paused; return true; }
        if (key.base === '+' || key.base === '=') { zoom = Math.min(2.6, zoom * 1.14); return true; }
        if (key.base === '-') { zoom = Math.max(0.45, zoom / 1.14); return true; }
        if (key.name === 'left') { yaw -= 0.16; return true; }
        if (key.name === 'right') { yaw += 0.16; return true; }
        if (key.name === 'up') { pitch = Math.max(-1.25, pitch - 0.12); return true; }
        if (key.name === 'down') { pitch = Math.min(1.25, pitch + 0.12); return true; }
      }
      if (opts.allowQuit && ((key.base === 'q' && !key.ctrl && !key.alt) || (key.ctrl && key.base === 'c'))) {
        app.stop();
        opts.onExit?.();
        return true;
      }
      if (!opts.allowQuit && key.ctrl && key.base === 'c') {
        return true;
      }
      return false;
    },
  });

  return {
    app,
    loadMesh(mesh: Mesh3D) {
      customMesh = mesh;
      scene = 'custom';
      zoom = 1.0;
      app.redraw();
    },
    setSkin(next: SceneSkin) {
      skin = next;
      app.redraw();
    },
    setScene(next: SceneKind) {
      scene = next;
      app.redraw();
    },
    stop() {
      app.stop();
    },
  };
}
