import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const PUB = path.join(ROOT, 'demo');
const OUT = path.join(PUB, 'brand');
const PATTERNS = path.join(OUT, 'patterns');

fs.mkdirSync(PATTERNS, { recursive: true });

export const SKINS = {
  horizon: {
    id: 'horizon',
    name: 'Horizon',
    tagline: 'Google Sans Flex on twilight glass — a terminal that does not feel like a terminal',
    orb: 'linear-gradient(135deg, #9cb4e2 0%, #e1c0cf 58%, #c98664 100%)',
    themeColor: '#b5c9e8',
    art: '/brand/art/skin-horizon.jpg',
    frameBg: '#eef3fb',
    frameInk: '#1e2544',
    accent: '#b87654',
    soft: '#8aa4d6',
    rose: '#d9b0cb',
    theme: {
      background: 'transparent',
      foreground: '#1e2544',
      cursor: '#b87654',
      cursorStyle: 'bar',
      fontFamily: '"Google Sans Flex", system-ui, -apple-system, sans-serif',
      fontSize: 14,
      lineHeight: 1.48,
      selection: 'rgba(178, 128, 194, 0.30)',
      searchMatch: 'rgba(214, 146, 110, 0.55)',
      link: '#9e6043',
      palette: [
        '#2c355f', '#a64d57', '#2b7a75', '#9e6839',
        '#3864b0', '#8c528e', '#327c98', '#68749d',
        '#5a6691', '#c25a64', '#33948d', '#b87b45',
        '#4e7fd0', '#a668a8', '#4697b5', '#1e2544',
      ],
    },
  },
  paper: {
    id: 'paper',
    name: 'Paper',
    tagline: 'IBM Plex Mono on warm cotton archival stock with vermilion underline caret',
    orb: 'linear-gradient(135deg, #f6f1e7 0%, #e7decb 65%, #c84b31 100%)',
    themeColor: '#f5f0e6',
    art: '/brand/art/skin-paper.jpg',
    frameBg: '#f6f1e7',
    frameInk: '#1e1b18',
    accent: '#c84b31',
    soft: '#9f9484',
    rose: '#d8b79f',
    theme: {
      background: 'transparent',
      foreground: '#1e1b18',
      cursor: '#c84b31',
      cursorStyle: 'underline',
      fontFamily: '"IBM Plex Mono", ui-monospace, SFMono-Regular, Menlo, monospace',
      fontSize: 13.5,
      lineHeight: 1.52,
      selection: 'rgba(200, 75, 49, 0.20)',
      searchMatch: 'rgba(200, 75, 49, 0.32)',
      link: '#b53f27',
      palette: [
        '#1e1b18', '#b83c24', '#2e6f56', '#9a651d',
        '#2b588d', '#7b4372', '#266c75', '#6e655a',
        '#585046', '#d64c32', '#3a8b6c', '#b77b25',
        '#396fb0', '#96548b', '#338892', '#1e1b18',
      ],
    },
  },
  dusk: {
    id: 'dusk',
    name: 'Dusk',
    tagline: 'Horizon after sunset — smoked indigo glass with warm amber-copper caret',
    orb: 'linear-gradient(135deg, #1b2244 0%, #3b2a4a 58%, #e29d63 100%)',
    themeColor: '#121526',
    art: '/brand/art/skin-dusk.jpg',
    frameBg: '#121526',
    frameInk: '#ebe6f4',
    accent: '#e29d63',
    soft: '#7d8cc9',
    rose: '#b283aa',
    theme: {
      background: 'transparent',
      foreground: '#ebe6f4',
      cursor: '#e29d63',
      cursorStyle: 'bar',
      fontFamily: '"Google Sans Flex", system-ui, -apple-system, sans-serif',
      fontSize: 14,
      lineHeight: 1.48,
      selection: 'rgba(226, 157, 99, 0.28)',
      searchMatch: 'rgba(226, 157, 99, 0.42)',
      link: '#e8ad78',
      palette: [
        '#252945', '#e47c87', '#6cc8ba', '#e5b173',
        '#86a8ef', '#c995de', '#7cc7dc', '#b4b0c9',
        '#6a6d8e', '#f2959f', '#89dbce', '#f2c48c',
        '#a2bef7', '#dbb0ec', '#98d8ea', '#f5f2fb',
      ],
    },
  },
  phosphor: {
    id: 'phosphor',
    name: 'Phosphor',
    tagline: 'Razor-sharp monospace engineering glass on obsidian carbon with ice-cyan block caret',
    orb: 'linear-gradient(135deg, #0b0e12 0%, #17232c 62%, #7cc4ff 100%)',
    themeColor: '#090c10',
    art: '/brand/art/skin-phosphor.jpg',
    frameBg: '#090c10',
    frameInk: '#e6edf3',
    accent: '#7cc4ff',
    soft: '#3a5064',
    rose: '#56d4c8',
    theme: {
      background: 'transparent',
      foreground: '#e6edf3',
      cursor: '#7cc4ff',
      cursorStyle: 'block',
      fontFamily: '"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace',
      fontSize: 13.5,
      lineHeight: 1.44,
      selection: 'rgba(124, 196, 255, 0.28)',
      searchMatch: 'rgba(246, 201, 69, 0.40)',
      link: '#7cc4ff',
      palette: [
        '#1c2128', '#f47067', '#57ab5a', '#c69026',
        '#539bf5', '#b083f0', '#39c5cf', '#adbac7',
        '#636e7b', '#ff938a', '#6bc46d', '#daaa3f',
        '#6cb6ff', '#dcbdfb', '#56d4dd', '#f0f6fc',
      ],
    },
  },
};

function markGeometry(opts = {}) {
  const {
    topFill = '#8aa4d6',
    midFill = '#1e2544',
    botFill = '#1e2544',
    caretFill = '#b87654',
  } = opts;
  return `
  <rect x="148" y="106" width="228" height="72" rx="36" fill="${topFill}"/>
  <rect x="64" y="218" width="384" height="76" rx="38" fill="${midFill}"/>
  <rect x="108" y="334" width="212" height="72" rx="36" fill="${botFill}"/>
  <circle cx="380" cy="370" r="36" fill="${caretFill}"/>`;
}

function monoMarkGeometry(color) {
  return markGeometry({
    topFill: color,
    midFill: color,
    botFill: color,
    caretFill: color,
  });
}

const mark3dJs = `const VERT = \`
attribute vec2 a_pos;
varying vec2 v_uv;
void main() {
  v_uv = a_pos;
  gl_Position = vec4(a_pos, 0.0, 1.0);
}
\`;

const FRAG = \`
precision highp float;
varying vec2 v_uv;

uniform vec2 u_res;
uniform float u_time;
uniform vec2 u_rot;
uniform float u_pulse;
uniform vec3 u_top;
uniform vec3 u_body;
uniform vec3 u_dot;

float sdCapsule(vec3 p, vec3 a, vec3 b, float r) {
  vec3 pa = p - a, ba = b - a;
  float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
  return length(pa - ba * h) - r;
}

mat2 rot2(float a) {
  float c = cos(a), s = sin(a);
  return mat2(c, -s, s, c);
}

vec2 map(vec3 p) {
  vec3 q = p;
  q.xz = rot2(u_rot.x) * q.xz;
  q.yz = rot2(u_rot.y) * q.yz;

  float t = u_time;
  float drift0 = sin(t * 1.15) * 0.032;
  float drift1 = sin(t * 1.15 + 1.3) * 0.024;
  float drift2 = sin(t * 1.15 + 2.4) * 0.030;
  float hop = u_pulse * 0.09;

  vec3 r0a = vec3(-0.28 + drift0 * 0.5, 0.44 + drift0, 0.0);
  vec3 r0b = vec3( 0.32 + drift0 * 0.5, 0.44 + drift0, 0.0);
  vec3 r1a = vec3(-0.56 + drift1 * 0.4, 0.00 + drift1, 0.0);
  vec3 r1b = vec3( 0.56 + drift1 * 0.4, 0.00 + drift1, 0.0);
  vec3 r2a = vec3(-0.44 - drift2 * 0.4, -0.44 + drift2, 0.0);
  vec3 r2b = vec3( 0.14 - drift2 * 0.4, -0.44 + drift2, 0.0);
  vec3 dotP = vec3(0.48, -0.44 + hop + sin(t * 1.7 + 0.8) * 0.025, 0.0);

  float rad = 0.145;
  float dotR = 0.155 + u_pulse * 0.018;

  float d0 = sdCapsule(q, r0a, r0b, rad);
  float d1 = sdCapsule(q, r1a, r1b, rad * 1.07);
  float d2 = sdCapsule(q, r2a, r2b, rad);
  float dDot = length(q - dotP) - dotR;

  float d = d0;
  float id = 0.0;
  if (d1 < d) { d = d1; id = 1.0; }
  if (d2 < d) { d = d2; id = 1.0; }
  if (dDot < d) { d = dDot; id = 2.0; }
  return vec2(d, id);
}

vec3 calcNormal(vec3 p) {
  vec2 e = vec2(0.0018, -0.0018);
  return normalize(
    e.xyy * map(p + e.xyy).x +
    e.yyx * map(p + e.yyx).x +
    e.yxy * map(p + e.yxy).x +
    e.xxx * map(p + e.xxx).x
  );
}

void main() {
  vec2 uv = v_uv;
  uv.x *= u_res.x / u_res.y;

  vec3 ro = vec3(0.0, 0.0, 3.25);
  vec3 rd = normalize(vec3(uv, -1.95));

  float t = 0.0;
  float minD = 1e5;
  float minT = 3.25;
  float matId = -1.0;
  bool hit = false;

  for (int i = 0; i < 64; i++) {
    vec3 p = ro + rd * t;
    vec2 h = map(p);
    if (h.x < minD) {
      minD = h.x;
      minT = t;
    }
    if (h.x < 0.0015) {
      hit = true;
      matId = h.y;
      break;
    }
    t += h.x;
    if (t > 6.5) break;
  }

  if (!hit) {
    gl_FragColor = vec4(0.0);
    return;
  }

  vec3 p = ro + rd * t;
  vec3 n = calcNormal(p);
  vec3 v = -rd;

  vec3 lKey = normalize(vec3(0.45, 0.80, 0.65));
  vec3 lFill = normalize(vec3(-0.75, 0.25, 0.60));
  float wrapKey = clamp((dot(n, lKey) + 0.65) / 1.65, 0.0, 1.0);
  float hemi = n.y * 0.5 + 0.5;
  float fill = clamp((dot(n, lFill) + 0.5) / 1.5, 0.0, 1.0);

  vec3 base = u_body;
  if (matId < 0.5) base = u_top;
  else if (matId > 1.5) base = u_dot;

  float shade = 0.60 + 0.28 * wrapKey + 0.12 * hemi + 0.06 * fill;
  vec3 col = clamp(base * shade, 0.0, 1.0);

  float px = 2.4 / min(u_res.x, u_res.y);
  float edgeAlpha = smoothstep(0.0, px * minT, max(0.0, -minD + px * minT));
  float silhouette = smoothstep(0.0, 0.14, max(dot(n, v), 0.0));
  gl_FragColor = vec4(col, clamp(max(edgeAlpha, silhouette), 0.0, 1.0));
}
\`;

function hexToRgb(hex) {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

export function mountCumulus3D(canvas, opts = {}) {
  const gl = canvas.getContext('webgl', { alpha: true, antialias: true, premultipliedAlpha: false });
  if (!gl) return { setPalette() {}, poke() {}, destroy() {} };

  const compile = (type, src) => {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
      throw new Error(gl.getShaderInfoLog(s) || 'shader compile error');
    }
    return s;
  };

  const prog = gl.createProgram();
  gl.attachShader(prog, compile(gl.VERTEX_SHADER, VERT));
  gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, FRAG));
  gl.linkProgram(prog);
  gl.useProgram(prog);

  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(prog, 'a_pos');
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

  const uRes = gl.getUniformLocation(prog, 'u_res');
  const uTime = gl.getUniformLocation(prog, 'u_time');
  const uRot = gl.getUniformLocation(prog, 'u_rot');
  const uPulse = gl.getUniformLocation(prog, 'u_pulse');
  const uTop = gl.getUniformLocation(prog, 'u_top');
  const uBody = gl.getUniformLocation(prog, 'u_body');
  const uDot = gl.getUniformLocation(prog, 'u_dot');

  let palette = {
    top: hexToRgb(opts.top ?? '#95b2e4'),
    body: hexToRgb(opts.body ?? '#38467a'),
    dot: hexToRgb(opts.dot ?? '#d8825a'),
  };

  let rotX = opts.initialYaw ?? 0.36;
  let rotY = opts.initialPitch ?? -0.18;
  let velX = 0;
  let velY = 0;
  let pointerX = 0;
  let pointerY = 0;
  let dragging = false;
  let lastX = 0;
  let lastY = 0;
  let movedDuringDrag = false;
  let pulse = 0;
  let pulseVel = 0;
  let t = opts.phase ?? 0;
  let lastTs = performance.now();
  let raf = 0;
  let destroyed = false;

  const reduced =
    typeof matchMedia !== 'undefined' &&
    matchMedia('(prefers-reduced-motion: reduce)').matches;

  const resize = () => {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(2, Math.round((rect.width || 300) * dpr));
    const h = Math.max(2, Math.round((rect.height || 300) * dpr));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    gl.viewport(0, 0, w, h);
  };

  const render = (now) => {
    const dt = Math.min(0.05, (now - lastTs) / 1000);
    lastTs = now;
    resize();

    if (!reduced) {
      t += dt;
      if (!dragging) {
        rotX += velX + dt * 0.14;
        rotY += velY;
        velX *= 0.93;
        velY *= 0.92;
        const targetY = -0.15 + pointerY * 0.35;
        rotY += (targetY - rotY) * 0.05;
      }
    }

    const spring = -pulse * 96 - pulseVel * 11;
    pulseVel += spring * dt;
    pulse += pulseVel * dt;

    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(prog);
    gl.uniform2f(uRes, canvas.width, canvas.height);
    gl.uniform1f(uTime, t);
    gl.uniform2f(uRot, rotX + pointerX * 0.32, rotY);
    gl.uniform1f(uPulse, pulse);
    gl.uniform3fv(uTop, palette.top);
    gl.uniform3fv(uBody, palette.body);
    gl.uniform3fv(uDot, palette.dot);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  };

  const loop = (now) => {
    if (destroyed) return;
    render(now);
    if (!reduced) raf = requestAnimationFrame(loop);
  };

  const onDown = (e) => {
    dragging = true;
    movedDuringDrag = false;
    lastX = e.clientX;
    lastY = e.clientY;
    canvas.setPointerCapture?.(e.pointerId);
    canvas.style.cursor = 'grabbing';
  };

  const onMove = (e) => {
    const rect = canvas.getBoundingClientRect();
    const nx = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
    const ny = ((e.clientY - rect.top) / Math.max(1, rect.height)) * 2 - 1;
    if (Math.abs(nx) < 1.8 && Math.abs(ny) < 1.8) {
      pointerX = Math.max(-1, Math.min(1, nx));
      pointerY = Math.max(-1, Math.min(1, ny));
    }
    if (!dragging) return;
    const dx = e.clientX - lastX;
    const dy = e.clientY - lastY;
    if (Math.abs(dx) + Math.abs(dy) > 3) movedDuringDrag = true;
    lastX = e.clientX;
    lastY = e.clientY;
    rotX += dx * 0.011;
    rotY = Math.max(-1.1, Math.min(1.1, rotY + dy * 0.011));
    velX = dx * 0.004;
    velY = dy * 0.004;
  };

  const onUp = () => {
    if (!dragging) return;
    dragging = false;
    canvas.style.cursor = 'grab';
    if (!movedDuringDrag) pulseVel = 5.6;
  };

  canvas.style.cursor = 'grab';
  canvas.style.touchAction = 'none';
  canvas.addEventListener('pointerdown', onDown);
  window.addEventListener('pointermove', onMove, { passive: true });
  window.addEventListener('pointerup', onUp);

  if (reduced) render(performance.now());
  else raf = requestAnimationFrame(loop);

  return {
    setPalette(next) {
      if (next.top) palette.top = hexToRgb(next.top);
      if (next.body) palette.body = hexToRgb(next.body);
      if (next.dot) palette.dot = hexToRgb(next.dot);
      pulseVel = 4.2;
      if (reduced) render(performance.now());
    },
    poke() {
      pulseVel = 5.6;
      if (reduced) render(performance.now());
    },
    destroy() {
      destroyed = true;
      cancelAnimationFrame(raf);
      canvas.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    },
  };
}
`;

const mark3dDts = `export declare function mountCumulus3D(
  canvas: HTMLCanvasElement,
  opts?: {
    top?: string;
    body?: string;
    dot?: string;
    initialYaw?: number;
    initialPitch?: number;
    phase?: number;
  },
): {
  setPalette(next: { top?: string; body?: string; dot?: string }): void;
  poke(): void;
  destroy(): void;
};
`;

const markAnimated = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" fill="none" role="img" aria-label="cloudterm animated DOM Cumulus mark">
  <rect x="148" y="106" width="228" height="72" rx="36" fill="#8aa4d6">
    <animate attributeName="x" values="148;164;142;148" keyTimes="0;0.38;0.74;1" dur="4.8s" repeatCount="indefinite" calcMode="spline" keySplines="0.45 0 0.55 1;0.45 0 0.55 1;0.45 0 0.55 1"/>
    <animate attributeName="width" values="228;206;242;228" keyTimes="0;0.38;0.74;1" dur="4.8s" repeatCount="indefinite" calcMode="spline" keySplines="0.45 0 0.55 1;0.45 0 0.55 1;0.45 0 0.55 1"/>
  </rect>
  <rect x="64" y="218" width="384" height="76" rx="38" fill="#1e2544">
    <animate attributeName="x" values="64;56;74;64" keyTimes="0;0.44;0.78;1" dur="4.8s" repeatCount="indefinite" calcMode="spline" keySplines="0.45 0 0.55 1;0.45 0 0.55 1;0.45 0 0.55 1"/>
    <animate attributeName="width" values="384;396;366;384" keyTimes="0;0.44;0.78;1" dur="4.8s" repeatCount="indefinite" calcMode="spline" keySplines="0.45 0 0.55 1;0.45 0 0.55 1;0.45 0 0.55 1"/>
  </rect>
  <rect x="108" y="334" width="212" height="72" rx="36" fill="#1e2544">
    <animate attributeName="width" values="148;238;238;148" keyTimes="0;0.42;0.76;1" dur="4.8s" repeatCount="indefinite" calcMode="spline" keySplines="0.3 0 0.2 1;0.4 0 0.6 1;0.45 0 0.2 1"/>
  </rect>
  <circle cx="380" cy="370" r="36" fill="#b87654">
    <animate attributeName="cx" values="316;406;406;316" keyTimes="0;0.42;0.76;1" dur="4.8s" repeatCount="indefinite" calcMode="spline" keySplines="0.3 0 0.2 1;0.4 0 0.6 1;0.45 0 0.2 1"/>
    <animate attributeName="opacity" values="1;1;0.28;1;0.28;1" keyTimes="0;0.42;0.54;0.66;0.76;1" dur="4.8s" repeatCount="indefinite"/>
    <animate attributeName="r" values="36;38;33;36" keyTimes="0;0.42;0.66;1" dur="4.8s" repeatCount="indefinite"/>
  </circle>
</svg>`;

const liveMarkJs = `export function mountCumulusMark(svg, opts = {}) {
  if (!svg) return { poke() {}, destroy() {} };
  const r0 = svg.querySelector('[data-r0]');
  const r1 = svg.querySelector('[data-r1]');
  const r2 = svg.querySelector('[data-r2]');
  const dot = svg.querySelector('[data-dot]');

  const reduced =
    typeof matchMedia !== 'undefined' &&
    matchMedia('(prefers-reduced-motion: reduce)').matches;
  const reach = opts.reach ?? 520;

  let tx = 0;
  let ty = 0;
  let cx = 0;
  let cy = 0;
  let hover = 0;
  let targetHover = 0;
  let burst = 0;
  let burstVel = 0;
  let phase = opts.phase ?? 0;
  let raf = 0;
  let destroyed = false;
  let lastTs = performance.now();

  const render = (now) => {
    const dt = Math.min(0.05, (now - lastTs) / 1000);
    lastTs = now;

    cx += (tx - cx) * 0.14;
    cy += (ty - cy) * 0.14;
    hover += (targetHover - hover) * 0.12;

    const spring = -burst * 140 - burstVel * 14;
    burstVel += spring * dt;
    burst += burstVel * dt;

    const r0x = 148 + cx * 24 * hover + burst * 16;
    const r0w = 228 + burst * 20;
    const r0y = 106 + cy * 10 * hover - Math.max(0, burst) * 12;

    const r1x = 64 + cx * 14 * hover - burst * 10;
    const r1w = 384 + burst * 14;
    const r1y = 218 + cy * 7 * hover - Math.max(0, burst) * 6;

    const r2x = 108 + cx * 18 * hover;
    const r2w = Math.max(120, Math.min(268, 212 + burst * 48 + cx * 18 * hover));
    const r2y = 334 + cy * 10 * hover;

    const dotX = r2x + r2w + 60;
    const dotY = r2y + 36 + cy * 8 * hover;
    const dotR = 36 + burst * 5 + (hover * 2);

    if (r0) {
      r0.setAttribute('x', r0x.toFixed(2));
      r0.setAttribute('y', r0y.toFixed(2));
      r0.setAttribute('width', r0w.toFixed(2));
    }
    if (r1) {
      r1.setAttribute('x', r1x.toFixed(2));
      r1.setAttribute('y', r1y.toFixed(2));
      r1.setAttribute('width', r1w.toFixed(2));
    }
    if (r2) {
      r2.setAttribute('x', r2x.toFixed(2));
      r2.setAttribute('y', r2y.toFixed(2));
      r2.setAttribute('width', r2w.toFixed(2));
    }
    if (dot) {
      dot.setAttribute('cx', dotX.toFixed(2));
      dot.setAttribute('cy', dotY.toFixed(2));
      dot.setAttribute('r', Math.max(26, dotR).toFixed(2));
    }
  };

  const isSettled = () =>
    Math.abs(tx - cx) < 0.002 &&
    Math.abs(ty - cy) < 0.002 &&
    Math.abs(targetHover - hover) < 0.002 &&
    Math.abs(burst) < 0.002 &&
    Math.abs(burstVel) < 0.002;

  const loop = (now) => {
    raf = 0;
    if (destroyed) return;
    render(now);
    if (!reduced && !isSettled()) raf = requestAnimationFrame(loop);
  };

  const wake = () => {
    if (destroyed || raf) return;
    lastTs = performance.now();
    if (reduced) render(lastTs);
    else raf = requestAnimationFrame(loop);
  };

  const onMove = (e) => {
    const rect = svg.getBoundingClientRect();
    const mx = rect.left + rect.width / 2;
    const my = rect.top + rect.height / 2;
    const dx = e.clientX - mx;
    const dy = e.clientY - my;
    const dist = Math.hypot(dx, dy);
    if (dist < reach) {
      const k = 1 - dist / reach;
      tx = Math.max(-1, Math.min(1, dx / (reach * 0.55))) * k;
      ty = Math.max(-1, Math.min(1, dy / (reach * 0.55))) * k;
      targetHover = 1;
      wake();
    } else if (targetHover !== 0 || tx !== 0 || ty !== 0) {
      tx = 0;
      ty = 0;
      targetHover = 0;
      wake();
    }
  };

  const poke = () => {
    burstVel = 8.5;
    wake();
  };

  const onClick = () => poke();

  window.addEventListener('pointermove', onMove, { passive: true });
  svg.addEventListener('click', onClick);
  svg.style.cursor = 'pointer';

  render(performance.now());

  return {
    poke,
    destroy() {
      destroyed = true;
      cancelAnimationFrame(raf);
      window.removeEventListener('pointermove', onMove);
      svg.removeEventListener('click', onClick);
    },
  };
}
`;

function liveMarkSvg(id, topFill, midFill, botFill, caretFill) {
  return `<svg id="${id}" viewBox="0 0 512 512" width="164" height="164" fill="none" role="img" aria-label="Interactive cloudterm DOM Cumulus mark">
  <rect data-r0 x="148" y="106" width="228" height="72" rx="36" fill="${topFill}"/>
  <rect data-r1 x="64" y="218" width="384" height="76" rx="38" fill="${midFill}"/>
  <rect data-r2 x="108" y="334" width="212" height="72" rx="36" fill="${botFill}"/>
  <circle data-dot cx="380" cy="370" r="36" fill="${caretFill}"/>
</svg>`;
}

const markColor = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" fill="none">${markGeometry()}</svg>`;
const markBwDark = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" fill="none">${monoMarkGeometry('#1e2544')}</svg>`;
const markBwLight = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" fill="none">${monoMarkGeometry('#f6f8fc')}</svg>`;

const markSolidDark = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" fill="none">
  <rect x="24" y="24" width="464" height="464" rx="116" fill="#1e2544"/>
  <g transform="translate(56 56) scale(0.78125)">${monoMarkGeometry('#f6f8fc')}</g>
</svg>`;

const markSolidLight = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" fill="none">
  <rect x="24" y="24" width="464" height="464" rx="116" fill="#f6f8fc"/>
  <g transform="translate(56 56) scale(0.78125)">${monoMarkGeometry('#1e2544')}</g>
</svg>`;

const faviconSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" fill="none">
  <rect width="64" height="64" rx="16" fill="#eef3fb"/>
  <g transform="translate(6 6) scale(0.1015625)">${markGeometry()}</g>
</svg>`;

const skinMarks = Object.fromEntries(
  Object.values(SKINS).map((s) => [
    `mark-${s.id}.svg`,
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" fill="none">
  <rect x="16" y="16" width="480" height="480" rx="112" fill="${s.frameBg}"/>
  <g transform="translate(48 48) scale(0.8125)">${markGeometry({
    topFill: s.soft,
    midFill: s.frameInk,
    botFill: s.frameInk,
    caretFill: s.accent,
  })}</g>
</svg>`,
  ]),
);

const lockupLight = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 700 160" fill="none">
  <g transform="translate(12 12) scale(0.265)">${markGeometry()}</g>
  <text x="168" y="101" fill="#1e2544" font-family="'Google Sans Flex', system-ui, -apple-system, sans-serif" font-size="74" font-weight="500" letter-spacing="-2.4">cloudterm</text>
  <text x="536" y="101" fill="#b87654" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="22" letter-spacing="1.5">DOM</text>
</svg>`;

const lockupDark = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 700 160" fill="none">
  <g transform="translate(12 12) scale(0.265)">${markGeometry({
    topFill: '#7d8cc9',
    midFill: '#ebe6f4',
    botFill: '#ebe6f4',
    caretFill: '#e29d63',
  })}</g>
  <text x="168" y="101" fill="#ebe6f4" font-family="'Google Sans Flex', system-ui, -apple-system, sans-serif" font-size="74" font-weight="500" letter-spacing="-2.4">cloudterm</text>
  <text x="536" y="101" fill="#e29d63" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="22" letter-spacing="1.5">DOM</text>
</svg>`;

const constructionSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 880 340" fill="none">
  <rect width="880" height="340" rx="16" fill="#0f1323"/>
  <g stroke="#293255" stroke-width="1">
    <line x1="0" y1="60" x2="880" y2="60"/>
    <line x1="0" y1="106" x2="880" y2="106"/>
    <line x1="0" y1="154" x2="880" y2="154"/>
    <line x1="0" y1="204" x2="880" y2="204"/>
    <line x1="0" y1="280" x2="880" y2="280"/>
    <line x1="110" y1="0" x2="110" y2="340"/>
    <line x1="330" y1="0" x2="330" y2="340"/>
    <line x1="440" y1="0" x2="440" y2="340"/>
    <line x1="770" y1="0" x2="770" y2="340"/>
  </g>
  <g transform="translate(110 60) scale(0.43)">
    ${markGeometry({
      topFill: '#7d8cc9',
      midFill: '#ebe6f4',
      botFill: '#ebe6f4',
      caretFill: '#e29d63',
    })}
  </g>
  <circle cx="273" cy="219" r="24" stroke="#e29d63" stroke-dasharray="4 4" stroke-width="1.2"/>
  <g font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="11.5" fill="#9ea8cc">
    <text x="464" y="102" fill="#e8e4f5" font-size="13" font-weight="600">DOM CUMULUS GEOMETRY · 512×512</text>
    <text x="464" y="132">01  Row 0 (sky)    x=148  w=228  h=72  rx=36</text>
    <text x="464" y="156">02  Row 1 (body)   x=64   w=384  h=76  rx=38</text>
    <text x="464" y="180">03  Row 2 (prompt) x=108  w=212  h=72  rx=36</text>
    <text x="464" y="204">04  Live Caret     cx=380 cy=370 r=36</text>
    <text x="464" y="236" fill="#e29d63">Zero terminal boxes or &gt;_ clichés — pure DOM rows forming a cloud</text>
  </g>
</svg>`;

const patterns = {
  'horizon-lines-light.svg': `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="32" viewBox="0 0 64 32"><line x1="0" y1="16" x2="64" y2="16" stroke="#1e2544" stroke-opacity="0.07" stroke-width="1"/><circle cx="32" cy="16" r="1.2" fill="#b87654" fill-opacity="0.28"/></svg>`,
  'horizon-lines-dark.svg': `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="32" viewBox="0 0 64 32"><line x1="0" y1="16" x2="64" y2="16" stroke="#ebe6f4" stroke-opacity="0.08" stroke-width="1"/><circle cx="32" cy="16" r="1.2" fill="#e29d63" fill-opacity="0.35"/></svg>`,
  'paper-grid-light.svg': `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><path d="M 24 0 L 0 0 0 24" fill="none" stroke="#1e1b18" stroke-opacity="0.06" stroke-width="1"/></svg>`,
  'phosphor-scan-dark.svg': `<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8" viewBox="0 0 8 8"><rect width="8" height="1" fill="#7cc4ff" fill-opacity="0.07"/></svg>`,
};

const brandHtml = `<!doctype html>
<html lang="en" data-skin="horizon">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>cloudterm · liquid brand system</title>
<meta name="robots" content="noindex, nofollow" />
<meta name="description" content="cloudterm's liquid identity: one 1-bit structural mark, four live DOM skins (Horizon, Paper, Dusk, Phosphor), typography, ANSI palettes, and downloadable SVG/JSON assets." />
<meta name="theme-color" content="#b5c9e8" />
<link rel="canonical" href="https://cloudterm.customer0.dev/brand" />
<link rel="icon" type="image/svg+xml" href="/brand/cloudterm-favicon.svg" />
<link rel="icon" type="image/png" sizes="32x32" href="/brand/favicon-32.png" />
<link rel="apple-touch-icon" sizes="180x180" href="/brand/apple-touch-icon.png" />
<meta property="og:type" content="website" />
<meta property="og:site_name" content="cloudterm" />
<meta property="og:title" content="cloudterm · liquid brand system" />
<meta property="og:description" content="A terminal that adapts to any surface. One 1-bit structural mark and four live skins — Horizon, Paper, Dusk, Phosphor." />
<meta property="og:url" content="https://cloudterm.customer0.dev/brand" />
<meta property="og:image" content="https://cloudterm.customer0.dev/og.png" />
<meta property="og:image:width" content="1200" />
<meta property="og:image:height" content="630" />
<meta name="twitter:card" content="summary_large_image" />
<meta name="twitter:site" content="@acoyfellow" />
<meta name="twitter:title" content="cloudterm · liquid brand system" />
<meta name="twitter:description" content="One 1-bit mark, four live DOM skins. Click any skin to morph the page." />
<meta name="twitter:image" content="https://cloudterm.customer0.dev/og.png" />
<link rel="preconnect" href="https://fonts.googleapis.com" />
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Google+Sans+Flex:opsz,wght@8..144,300..700&family=IBM+Plex+Mono:wght@400;500;600&family=JetBrains+Mono:wght@400;500&display=swap" />
<link rel="stylesheet" href="/brand/brand.css" />
</head>
<body>
<div class="wrap">
  <header>
    <div class="h-left">
      <h1>cloudterm · liquid brand</h1>
      <p class="sub">One structural mark, any surface. Generated by <code>scripts/build-brand.mjs</code> · <a href="/">Open live terminal</a> · <a href="/llms.txt">llms.txt</a></p>
    </div>
    <div class="morph" role="group" aria-label="Morph page skin">
      ${Object.values(SKINS)
        .map(
          (s, idx) =>
            `<button type="button" data-pick="${s.id}" class="${idx === 0 ? 'active' : ''}"><span class="orb orb-${s.id}"></span>${s.name}</button>`,
        )
        .join('')}
    </div>
  </header>

  <section>
    <h2>01 · Liquid Identity &amp; Lockups</h2>
    <p class="lede">cloudterm is pure DOM — not a locked black canvas. Its mark drops the cliché terminal box and <code>&gt;_</code> chevron: three staggered DOM text rows forming a floating cloud, punctuated by a live caret dot that absorbs whatever skin hosts it.</p>
    <div class="grid g4 mb14">
      ${Object.values(SKINS)
        .map(
          (s) =>
            `<div class="tile tile-skin-${s.id}"><img src="/brand/mark-${s.id}.svg" width="108" alt="cloudterm ${s.name} mark" /><small>mark-${s.id}.svg</small></div>`,
        )
        .join('')}
    </div>
    <div class="grid g2">
      <div class="tile paper"><img src="/brand/cloudterm-lockup-light.svg" width="320" alt="cloudterm light lockup" /><small>cloudterm-lockup-light.svg</small></div>
      <div class="tile ink"><img src="/brand/cloudterm-lockup-dark.svg" width="320" alt="cloudterm dark lockup" /><small>cloudterm-lockup-dark.svg</small></div>
    </div>
  </section>

  <section>
    <h2>02 · 1-Bit Monochrome First</h2>
    <p class="lede">Pure flat geometry before color or glass. Holds cleanly from a 16px browser favicon up to print stamps.</p>
    <div class="grid g3">
      <div class="tile paper"><img src="/brand/cloudterm-mark-bw-dark.svg" width="124" alt="mono dark" /><small>cloudterm-mark-bw-dark.svg</small></div>
      <div class="tile ink"><img src="/brand/cloudterm-mark-bw-light.svg" width="124" alt="mono light" /><small>cloudterm-mark-bw-light.svg</small></div>
      <div class="tile paper"><img src="/brand/cloudterm-mark-solid-dark.svg" width="124" alt="solid dark" /><small>cloudterm-mark-solid-dark.svg</small></div>
      <div class="tile ink"><img src="/brand/cloudterm-mark-solid-light.svg" width="124" alt="solid light" /><small>cloudterm-mark-solid-light.svg</small></div>
      <div class="tile paper span-2">
        <div class="sizes">
          <figure><img src="/brand/cloudterm-favicon.svg" width="48" alt="48px favicon" /><figcaption>48px</figcaption></figure>
          <figure><img src="/brand/cloudterm-favicon.svg" width="32" alt="32px favicon" /><figcaption>32px</figcaption></figure>
          <figure><img src="/brand/cloudterm-favicon.svg" width="24" alt="24px favicon" /><figcaption>24px</figcaption></figure>
          <figure><img src="/brand/cloudterm-favicon.svg" width="16" alt="16px favicon" /><figcaption>16px</figcaption></figure>
        </div>
        <small>cloudterm-favicon.svg</small>
      </div>
    </div>
  </section>

  <section>
    <h2>03 · 3D Matte Mark &amp; Construction</h2>
    <p class="lede">Dead-matte molded finish (soft diffuse shading only, zero specular gleam). Drag to spin 360° or click to pulse — switch skins above to morph the colors live.</p>
    <div class="grid g3">
      <div class="tile paper sculpt-tile" data-sculpt-tile>
        <canvas id="sculpt-main"></canvas>
        <small>cloudterm-mark-3d.js · matte 3D (drag / click)</small>
      </div>
      <div class="tile paper"><img src="/brand/cloudterm-mark-animated.svg" width="152" alt="cloudterm standalone animated SVG" /><small>cloudterm-mark-animated.svg · standalone 2D SVG</small></div>
      <div class="tile obsidian construction-tile"><img src="/brand/construction.svg" width="320" alt="cloudterm construction grid" /><small>construction.svg · 512×512</small></div>
    </div>
  </section>

  <section>
    <h2>04 · The Four Skins</h2>
    <p class="lede">Each skin pairs a Workers AI FLUX atmosphere plate with its own font family (proportional or monospace), cursor shape (bar, underline, or block), and 16-color ANSI palette. Hot-swappable at runtime with <code>term.setTheme()</code>.</p>
    <div class="grid g2">
      ${Object.values(SKINS)
        .map(
          (s) => `<article class="skin-card">
        <div class="skin-art">
          <img class="plate" src="${s.art}" alt="${s.name} atmosphere plate" loading="lazy" />
          <img class="badge" src="/brand/mark-${s.id}.svg" alt="${s.name} badge" />
        </div>
        <div class="skin-body">
          <div class="skin-top"><b>${s.name}</b><a href="/?skin=${s.id}">Try ${s.name} live →</a></div>
          <p class="skin-desc">${s.tagline}</p>
          <div class="swatches" data-skin="${s.id}" title="ANSI 0-15 palette">${s.theme.palette.map(() => `<span></span>`).join('')}</div>
        </div>
      </article>`,
        )
        .join('')}
    </div>
  </section>

  <section>
    <h2>05 · Drop-In Skin Snippet</h2>
    <p class="lede">Switch any mounted cloudterm instance on the fly without remounting or losing scrollback.</p>
    <pre class="code" id="snippet"></pre>
  </section>

  <section>
    <h2>06 · OpenGraph Card &amp; Assets</h2>
    <p class="lede">1200×630 social unfurl card plus every vector mark, icon, and JSON token file.</p>
    <div class="og-frame mb24"><img src="/og.png" alt="cloudterm OpenGraph card" /></div>
    <table class="files">
      <tr><td><a href="/brand/cloudterm-mark.svg">cloudterm-mark.svg</a></td><td>Primary DOM Cumulus mark</td></tr>
      <tr><td><a href="/brand/cloudterm-mark-animated.svg">cloudterm-mark-animated.svg</a></td><td>Standalone SMIL animated DOM Cumulus (typing + drift + caret)</td></tr>
      <tr><td><a href="/brand/cloudterm-mark-3d.js">cloudterm-mark-3d.js</a></td><td>Real-time 3D SDF raymarched liquid sculpture (WebGL, 0 deps)</td></tr>
      <tr><td><a href="/brand/cloudterm-mark-live.js">cloudterm-mark-live.js</a></td><td>Interactive 2D SVG spring + pointer-tracking module</td></tr>
      <tr><td><a href="/brand/cloudterm-lockup-light.svg">cloudterm-lockup-light.svg</a></td><td>Mark + wordmark for light glass &amp; paper</td></tr>
      <tr><td><a href="/brand/cloudterm-lockup-dark.svg">cloudterm-lockup-dark.svg</a></td><td>Mark + wordmark for dark dusk &amp; obsidian</td></tr>
      <tr><td><a href="/brand/cloudterm-mark-bw-dark.svg">cloudterm-mark-bw-dark.svg</a></td><td>1-bit monochrome dark ink</td></tr>
      <tr><td><a href="/brand/cloudterm-mark-bw-light.svg">cloudterm-mark-bw-light.svg</a></td><td>1-bit monochrome light ink</td></tr>
      <tr><td><a href="/brand/cloudterm-favicon.svg">cloudterm-favicon.svg</a></td><td>Crisp scalable SVG favicon</td></tr>
      <tr><td><a href="/brand/construction.svg">construction.svg</a></td><td>512×512 construction grid</td></tr>
      <tr><td><a href="/brand/tokens.json">tokens.json</a></td><td>All 4 liquid skins as JSON theme tokens</td></tr>
      <tr><td><a href="/og.png">/og.png</a></td><td>1200×630 social card</td></tr>
    </table>
  </section>
</div>
<script type="module" src="/brand/brand.js"></script>
</body>
</html>
`;

const liveMarkDts = `export declare function mountCumulusMark(
  svg: SVGSVGElement | null,
  opts?: { reach?: number; phase?: number },
): { poke(): void; destroy(): void };
`;

const brandCss = `  :root {
    --page-bg: linear-gradient(178deg, #a6bce2 0%, #ccd9ec 30%, #eceef5 55%, #f0ddd8 78%, #d2dae9 100%);
    --card: rgba(252, 253, 255, 0.72);
    --card-solid: #f7f9fd;
    --line: rgba(30, 37, 68, 0.12);
    --ink: #1e2544;
    --dim: #546086;
    --accent: #b87654;
    --font: "Google Sans Flex", system-ui, -apple-system, sans-serif;
    --mono: "IBM Plex Mono", ui-monospace, SFMono-Regular, Menlo, monospace;
  }
  html[data-skin="paper"] {
    --page-bg: linear-gradient(180deg, #f8f4ec 0%, #f1eadc 100%);
    --card: #fdfbf7;
    --card-solid: #fdfbf7;
    --line: rgba(30, 27, 24, 0.14);
    --ink: #1e1b18;
    --dim: #62594e;
    --accent: #c84b31;
    --font: "IBM Plex Mono", ui-monospace, monospace;
  }
  html[data-skin="dusk"] {
    --page-bg: linear-gradient(175deg, #0d1021 0%, #1c1832 54%, #2c1e2e 82%, #141628 100%);
    --card: rgba(20, 23, 44, 0.74);
    --card-solid: #171a31;
    --line: rgba(235, 230, 244, 0.12);
    --ink: #ebe6f4;
    --dim: #a09bbd;
    --accent: #e29d63;
    --font: "Google Sans Flex", system-ui, sans-serif;
  }
  html[data-skin="phosphor"] {
    --page-bg: radial-gradient(circle at 80% 0%, #12212d 0%, #090c10 52%, #07090c 100%);
    --card: rgba(14, 19, 25, 0.88);
    --card-solid: #0f141b;
    --line: rgba(124, 196, 255, 0.16);
    --ink: #e6edf3;
    --dim: #8b99a8;
    --accent: #7cc4ff;
    --font: "JetBrains Mono", ui-monospace, monospace;
  }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    min-height: 100vh;
    background: var(--page-bg);
    background-attachment: fixed;
    color: var(--ink);
    font: 400 14.5px/1.6 var(--font);
    -webkit-font-smoothing: antialiased;
    transition: background 320ms ease, color 220ms ease;
  }
  a { color: inherit; }
  .wrap { max-width: 1080px; margin: 0 auto; padding: 36px 28px 96px; }
  header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 18px;
    flex-wrap: wrap;
    padding-bottom: 28px;
    border-bottom: 1px solid var(--line);
  }
  .h-left { display: flex; flex-direction: column; gap: 6px; }
  h1 { margin: 0; font-size: 28px; font-weight: 500; letter-spacing: -0.025em; }
  .sub { margin: 0; color: var(--dim); font-size: 13.5px; }
  .sub a { color: var(--accent); text-decoration: none; }
  .sub a:hover { text-decoration: underline; }
  .morph {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 6px 10px;
    border-radius: 999px;
    background: var(--card);
    border: 1px solid var(--line);
    backdrop-filter: blur(18px);
  }
  .morph button {
    appearance: none;
    border: 0;
    background: transparent;
    color: var(--dim);
    font: 500 12px/1 var(--font);
    padding: 6px 11px;
    border-radius: 999px;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    gap: 7px;
    transition: background 150ms ease, color 150ms ease;
  }
  .morph button.active {
    background: var(--line);
    color: var(--ink);
  }
  .orb {
    width: 10px;
    height: 10px;
    border-radius: 999px;
    display: inline-block;
    box-shadow: inset 0 0 0 1px rgba(0, 0, 0, 0.16);
  }
  section { padding: 42px 0; border-bottom: 1px solid var(--line); }
  section:last-child { border-bottom: 0; }
  h2 { margin: 0 0 8px; font-size: 13px; font-family: var(--mono); text-transform: uppercase; letter-spacing: 0.08em; color: var(--accent); font-weight: 500; }
  .lede { margin: 0 0 22px; color: var(--dim); max-width: 68ch; }
  .grid { display: grid; gap: 14px; }
  .g2 { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .g3 { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  .g4 { grid-template-columns: repeat(4, minmax(0, 1fr)); }
  @media (max-width: 820px) { .g2, .g3, .g4 { grid-template-columns: 1fr; } }
  .tile {
    position: relative;
    border-radius: 16px;
    padding: 32px 24px 40px;
    border: 1px solid var(--line);
    background: var(--card);
    backdrop-filter: blur(20px);
    display: grid;
    place-items: center;
    min-height: 180px;
  }
  .tile.ink { background: #101324; color: #ebe6f4; border-color: rgba(255, 255, 255, 0.12); }
  .tile.paper { background: #faf8f4; color: #1e1b18; border-color: rgba(30, 27, 24, 0.12); }
  .tile.obsidian { background: #090c10; color: #e6edf3; border-color: rgba(124, 196, 255, 0.16); }
  .tile small { position: absolute; left: 14px; bottom: 11px; font-family: var(--mono); font-size: 11px; opacity: 0.68; }
  .tile img { max-width: 100%; display: block; }
  .skin-card {
    border-radius: 18px;
    overflow: hidden;
    border: 1px solid var(--line);
    background: var(--card);
    backdrop-filter: blur(20px);
    display: flex;
    flex-direction: column;
  }
  .skin-art {
    position: relative;
    aspect-ratio: 16 / 10;
    overflow: hidden;
  }
  .skin-art img.plate { width: 100%; height: 100%; object-fit: cover; display: block; }
  .skin-art img.badge {
    position: absolute;
    left: 14px;
    bottom: 14px;
    width: 44px;
    height: 44px;
    border-radius: 11px;
    box-shadow: 0 8px 22px rgba(0, 0, 0, 0.28);
  }
  .skin-body { padding: 16px 18px 18px; display: flex; flex-direction: column; gap: 10px; flex: 1; }
  .skin-top { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; }
  .skin-top b { font-size: 15px; font-weight: 600; }
  .skin-top a { font-family: var(--mono); font-size: 11.5px; color: var(--accent); text-decoration: none; }
  .skin-top a:hover { text-decoration: underline; }
  .skin-desc { margin: 0; font-size: 12.5px; color: var(--dim); line-height: 1.45; }
  .swatches { display: grid; grid-template-columns: repeat(8, 1fr); gap: 3px; margin-top: auto; }
  .swatches span { height: 14px; border-radius: 3px; box-shadow: inset 0 0 0 1px rgba(0, 0, 0, 0.12); }
  .sizes { display: flex; align-items: flex-end; gap: 28px; }
  .sizes figure { margin: 0; display: grid; justify-items: center; gap: 8px; }
  figcaption { font-family: var(--mono); font-size: 11px; opacity: 0.72; }
  pre.code {
    margin: 0;
    padding: 18px 20px;
    border-radius: 14px;
    background: #101324;
    color: #ebe6f4;
    border: 1px solid rgba(255, 255, 255, 0.12);
    font: 400 12.5px/1.55 var(--mono);
    overflow-x: auto;
  }
  .og-frame {
    border-radius: 16px;
    overflow: hidden;
    border: 1px solid var(--line);
    box-shadow: 0 24px 60px rgba(15, 22, 48, 0.14);
  }
  .og-frame img { width: 100%; display: block; }
  .files { width: 100%; border-collapse: collapse; font-size: 13px; }
  .files td { padding: 10px 0; border-bottom: 1px solid var(--line); }
  .files td:first-child { width: 290px; font-family: var(--mono); }
  .files a { color: var(--accent); text-decoration: none; }
  .files a:hover { text-decoration: underline; }

  .mb14 { margin-bottom: 14px; }
  .mb24 { margin-bottom: 24px; }
  .span-2 { grid-column: span 2; }
  .sculpt-tile { min-height: 290px; padding: 12px 12px 38px; }
  #sculpt-main { width: 256px; height: 228px; display: block; }
  .construction-tile { padding: 18px; }
${Object.values(SKINS).map((s) => [
  `  .orb-${s.id} { background: ${s.orb}; }`,
  `  .tile-skin-${s.id} { background: ${s.frameBg}; color: ${s.frameInk}; }`,
  ...s.theme.palette.map((c, i) => `  .swatches[data-skin="${s.id}"] span:nth-child(${i + 1}) { background: ${c}; }`),
].join('\n')).join('\n')}
`;

const brandJs = `import { mountCumulus3D } from '/brand/cloudterm-mark-3d.js';
const SKINS = ${JSON.stringify(SKINS)};
const PLASTIC = {
  horizon: { top: '#9ab6e8', body: '#36457d', dot: '#d8825a', rim: '#ffffff' },
  paper: { top: '#cfc5b6', body: '#2b2622', dot: '#e05336', rim: '#fff9ef' },
  dusk: { top: '#8c9ee0', body: '#473c73', dot: '#f0a666', rim: '#f7e6dc' },
  phosphor: { top: '#4d7694', body: '#233240', dot: '#7cc4ff', rim: '#d9f2ff' },
};
const snippet = document.getElementById('snippet');
const buttons = [...document.querySelectorAll('[data-pick]')];
const sculptTiles = [...document.querySelectorAll('[data-sculpt-tile]')];

const sculptures = [
  mountCumulus3D(document.getElementById('sculpt-main'), {
    ...PLASTIC.horizon,
    initialYaw: 0.24,
    initialPitch: -0.16,
    phase: 0.3,
  }),
];

function apply(id) {
  const s = SKINS[id] || SKINS.horizon;
  const p = PLASTIC[s.id] || PLASTIC.horizon;
  document.documentElement.dataset.skin = s.id;
  document.querySelector('meta[name="theme-color"]').setAttribute('content', s.themeColor);
  for (const b of buttons) b.classList.toggle('active', b.dataset.pick === s.id);
  snippet.textContent = 'term.setTheme(' + JSON.stringify(s.theme, null, 2) + ');';
  for (const tile of sculptTiles) {
    tile.style.background = s.frameBg;
    tile.style.color = s.frameInk;
  }
  for (const sc of sculptures) sc.setPalette(p);
}
for (const b of buttons) b.onclick = () => apply(b.dataset.pick);
const q = new URLSearchParams(location.search).get('skin');
apply(q && SKINS[q] ? q : 'horizon');
`;

const files = [
  ['cloudterm-mark.svg', markColor],
  ['cloudterm-mark-animated.svg', markAnimated],
  ['cloudterm-mark-3d.js', mark3dJs],
  ['cloudterm-mark-3d.d.ts', mark3dDts],
  ['cloudterm-mark-live.js', liveMarkJs],
  ['cloudterm-mark-live.d.ts', liveMarkDts],
  ['cloudterm-mark-bw-dark.svg', markBwDark],
  ['cloudterm-mark-bw-light.svg', markBwLight],
  ['cloudterm-mark-solid-dark.svg', markSolidDark],
  ['cloudterm-mark-solid-light.svg', markSolidLight],
  ['cloudterm-favicon.svg', faviconSvg],
  ['cloudterm-lockup-light.svg', lockupLight],
  ['cloudterm-lockup-dark.svg', lockupDark],
  ['construction.svg', constructionSvg],
  ['tokens.json', JSON.stringify(SKINS, null, 2) + '\n'],
  ['brand.css', brandCss],
  ['brand.js', brandJs],
  ['index.html', brandHtml],
  ...Object.entries(skinMarks),
];

for (const [name, content] of files) {
  fs.writeFileSync(path.join(OUT, name), content);
}
for (const [name, content] of Object.entries(patterns)) {
  fs.writeFileSync(path.join(PATTERNS, name), content);
}

const manifest = {
  name: 'cloudterm',
  short_name: 'cloudterm',
  description: 'A liquid pure-DOM web terminal (~19 KB gz, 0 WASM).',
  start_url: '/',
  display: 'standalone',
  background_color: '#b5c9e8',
  theme_color: '#b5c9e8',
  icons: [
    { src: '/brand/cloudterm-favicon.svg', sizes: 'any', type: 'image/svg+xml' },
    { src: '/brand/apple-touch-icon.png', sizes: '180x180', type: 'image/png' },
  ],
};
fs.writeFileSync(path.join(PUB, 'site.webmanifest'), JSON.stringify(manifest, null, 2) + '\n');

fs.writeFileSync(
  path.join(PUB, 'robots.txt'),
  'User-agent: *\nAllow: /\n\nSitemap: https://cloudterm.customer0.dev/sitemap.xml\n',
);

const ORIGIN = ['https:', '', 'cloudterm.customer0.dev'].join('/');
fs.writeFileSync(
  path.join(PUB, 'sitemap.xml'),
  `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url><loc>${ORIGIN}/</loc><priority>1.0</priority></url>
  <url><loc>${ORIGIN}/docs</loc><priority>0.9</priority></url>
  <url><loc>${ORIGIN}/llms.txt</loc><priority>0.6</priority></url>
</urlset>
`,
);

console.log(`Built liquid brand system (${files.length} files + ${Object.keys(patterns).length} patterns) in ${OUT}`);
