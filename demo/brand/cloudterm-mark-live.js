export function mountCumulusMark(svg, opts = {}) {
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
    if (!reduced) phase += dt * 1.45;

    cx += (tx - cx) * 0.12;
    cy += (ty - cy) * 0.12;
    hover += (targetHover - hover) * 0.1;

    const spring = -burst * 140 - burstVel * 14;
    burstVel += spring * dt;
    burst += burstVel * dt;

    const wave0 = reduced ? 0 : Math.sin(phase * 0.9) * 14;
    const wave1 = reduced ? 0 : Math.cos(phase * 0.78 + 0.8) * 12;
    const typeWave = reduced ? 0 : (Math.sin(phase * 1.15 - 0.6) * 0.5 + 0.5) * 62 - 22;

    const r0x = 148 + wave0 + cx * 24 * hover + burst * 16;
    const r0w = 228 - wave0 * 0.6 + burst * 20;
    const r0y = 106 + cy * 10 * hover - Math.max(0, burst) * 12;

    const r1x = 64 + wave1 + cx * 14 * hover - burst * 10;
    const r1w = 384 - wave1 * 0.5 + burst * 14;
    const r1y = 218 + cy * 7 * hover - Math.max(0, burst) * 6;

    const r2x = 108 + cx * 18 * hover;
    const r2w = Math.max(120, Math.min(268, 198 + typeWave + burst * 48 + cx * 18 * hover));
    const r2y = 334 + cy * 10 * hover;

    const dotX = r2x + r2w + 60;
    const dotY = r2y + 36 + cy * 8 * hover;
    const blinkCycle = reduced ? 1 : 0.72 + 0.28 * Math.cos(phase * 2.4);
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
      dot.setAttribute('opacity', Math.min(1, blinkCycle + Math.abs(burst) * 0.4).toFixed(3));
    }
  };

  const loop = (now) => {
    if (destroyed) return;
    render(now);
    if (!reduced) raf = requestAnimationFrame(loop);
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
    } else {
      tx = 0;
      ty = 0;
      targetHover = 0;
    }
  };

  const poke = () => {
    burstVel = 8.5;
    if (reduced) render(performance.now());
  };

  const onClick = () => poke();

  window.addEventListener('pointermove', onMove, { passive: true });
  svg.addEventListener('click', onClick);
  svg.style.cursor = 'pointer';

  if (reduced) render(performance.now());
  else raf = requestAnimationFrame(loop);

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
