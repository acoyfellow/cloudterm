const VERT = `
attribute vec2 a_pos;
varying vec2 v_uv;
void main() {
  v_uv = a_pos;
  gl_Position = vec4(a_pos, 0.0, 1.0);
}
`;

const FRAG = `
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
`;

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
