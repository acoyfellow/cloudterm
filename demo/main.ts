import { mountCumulusMark } from './brand/cloudterm-mark-live.js';
import { mountShowreel, type ActId, type SkinId } from './showreel.ts';

const host = document.getElementById('term') as HTMLDivElement;
const stage = document.getElementById('stage') as HTMLDivElement;
const sizeEl = document.getElementById('size') as HTMLSpanElement;
const xrayBtn = document.getElementById('toggle-xray') as HTMLButtonElement;
const pauseBtn = document.getElementById('toggle-pause') as HTMLButtonElement;
const xrayBody = document.getElementById('xray-body') as HTMLDivElement;
const xrayCount = document.getElementById('xray-count') as HTMLSpanElement;
const backdropArt = document.getElementById('backdrop-art') as HTMLDivElement;
const brandMark = document.getElementById('brand-mark') as SVGSVGElement;
const metaTheme = document.querySelector('meta[name="theme-color"]') as HTMLMetaElement | null;
const cosmBtn = document.getElementById('demo-osc') as HTMLButtonElement;
const actButtons = [...document.querySelectorAll<HTMLButtonElement>('[data-act]')];

const liveMark = mountCumulusMark(brandMark, { reach: 360 });
void liveMark;

const PAUSE_SVG = `<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="6" y="5" width="4" height="14" rx="1"></rect><rect x="14" y="5" width="4" height="14" rx="1"></rect></svg>`;
const PLAY_SVG = `<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><polygon points="7 5 19 12 7 19 7 5"></polygon></svg>`;

const SKINS: Record<SkinId, { art: string; themeColor: string; mark: { top: string; ink: string; dot: string } }> = {
  horizon: {
    art: '/brand/art/skin-horizon.jpg',
    themeColor: '#b5c9e8',
    mark: { top: '#8aa4d6', ink: '#1e2544', dot: '#b87654' },
  },
  paper: {
    art: '/brand/art/skin-paper.jpg',
    themeColor: '#f5f0e6',
    mark: { top: '#c9a98a', ink: '#1f1b16', dot: '#c84b31' },
  },
  dusk: {
    art: '/brand/art/skin-dusk.jpg',
    themeColor: '#121526',
    mark: { top: '#7f93cb', ink: '#eef1fb', dot: '#e29d63' },
  },
  phosphor: {
    art: '/brand/art/skin-phosphor.jpg',
    themeColor: '#090c10',
    mark: { top: '#4a6074', ink: '#e4ebf2', dot: '#7cc4ff' },
  },
};

function isSkinId(v: string | null | undefined): v is SkinId {
  return v === 'horizon' || v === 'paper' || v === 'dusk' || v === 'phosphor';
}

function initialSkinId(): SkinId {
  const fromQuery = new URLSearchParams(location.search).get('skin');
  if (isSkinId(fromQuery)) return fromQuery;
  const fromSsr = document.documentElement.dataset.skin;
  if (isSkinId(fromSsr)) return fromSsr;
  return 'horizon';
}

let activeSkinId: SkinId = initialSkinId();
let xrayTimer = 0;

function applyChromeSkin(id: SkinId): void {
  const skin = SKINS[id];
  activeSkinId = id;
  document.documentElement.dataset.skin = id;
  backdropArt.style.backgroundImage = `url("${skin.art}")`;
  brandMark.querySelector('[data-r0]')?.setAttribute('fill', skin.mark.top);
  brandMark.querySelector('[data-r1]')?.setAttribute('fill', skin.mark.ink);
  brandMark.querySelector('[data-r2]')?.setAttribute('fill', skin.mark.ink);
  brandMark.querySelector('[data-dot]')?.setAttribute('fill', skin.mark.dot);
  metaTheme?.setAttribute('content', skin.themeColor);
  for (const btn of document.querySelectorAll<HTMLButtonElement>('[data-skin-btn]')) {
    btn.classList.toggle('active', btn.dataset.skinBtn === id);
  }
}

applyChromeSkin(activeSkinId);

function renderXray(): void {
  if (stage.classList.contains('no-xray')) return;
  const lines = host.querySelectorAll<HTMLDivElement>('.cloudterm-line');
  const spans = host.querySelectorAll('.cloudterm-line span');
  xrayCount.textContent = `${lines.length} lines · ${spans.length} spans`;
  const frag = document.createDocumentFragment();
  const visible = [...lines].slice(0, 18);
  for (const line of visible) {
    const row = document.createElement('div');
    row.className = 'xray-line';
    const num = document.createElement('span');
    num.className = 'xray-num';
    num.textContent = line.dataset.line ?? '';
    const markup = document.createElement('code');
    markup.className = 'xray-code';
    const raw = line.innerHTML || line.outerHTML;
    markup.textContent = raw.length > 140 ? raw.slice(0, 140) + '…' : raw;
    row.append(num, markup);
    frag.append(row);
  }
  xrayBody.replaceChildren(frag);
}

let lastUiAct: ActId | null = null;
let lastProgressStr = '';
let lastSizeStr = '';

const reel = await mountShowreel(host, activeSkinId, {
  onResize(cols, rows) {
    const next = `${cols} × ${rows}`;
    if (next !== lastSizeStr) {
      lastSizeStr = next;
      sizeEl.textContent = next;
    }
  },
  onActChange(act, progress) {
    if (act !== lastUiAct) {
      lastUiAct = act;
      lastProgressStr = '';
      for (const btn of actButtons) {
        const on = btn.dataset.act === act;
        btn.classList.toggle('active', on);
        btn.setAttribute('aria-selected', String(on));
        if (!on) btn.style.removeProperty('--act-progress');
      }
    }
    const activeBtn = actButtons.find((b) => b.dataset.act === act);
    if (activeBtn) {
      const nextProgress = (reel?.isPaused() ? 1 : Math.max(0.06, progress)).toFixed(3);
      if (nextProgress !== lastProgressStr) {
        lastProgressStr = nextProgress;
        activeBtn.style.setProperty('--act-progress', nextProgress);
      }
    }
  },
  onCosmChange(active) {
    cosmBtn.classList.toggle('active', active);
    cosmBtn.setAttribute('aria-pressed', String(active));
    lastUiAct = null;
    if (!active) return;
    for (const btn of actButtons) {
      btn.classList.remove('active');
      btn.setAttribute('aria-selected', 'false');
    }
  },
  onPauseChange(paused) {
    pauseBtn.innerHTML = paused ? PLAY_SVG : PAUSE_SVG;
    pauseBtn.setAttribute('aria-pressed', String(paused));
    pauseBtn.title = paused ? 'Resume loop' : 'Pause loop';
    pauseBtn.setAttribute('aria-label', paused ? 'Resume loop' : 'Pause loop');
  },
});

const queryMode = new URLSearchParams(location.search).get('mode');
if (queryMode === 'cosm') {
  void reel.playCosm();
} else if (queryMode === '3d' || queryMode === 'dom' || queryMode === 'tui' || queryMode === 'repl') {
  reel.jumpTo(queryMode);
  if (queryMode === 'repl') reel.setPaused(true);
}

for (const btn of actButtons) {
  btn.addEventListener('click', () => {
    const act = btn.dataset.act as ActId | undefined;
    if (act) reel.jumpTo(act);
    reel.focus();
  });
}

cosmBtn.addEventListener('click', () => {
  void reel.playCosm();
  reel.focus();
});

pauseBtn.addEventListener('click', () => {
  reel.setPaused(!reel.isPaused());
  reel.focus();
});

xrayBtn.addEventListener('click', () => {
  const open = stage.classList.contains('no-xray');
  stage.classList.toggle('no-xray', !open);
  xrayBtn.classList.toggle('active', open);
  xrayBtn.setAttribute('aria-pressed', String(open));
  if (xrayTimer) {
    window.clearInterval(xrayTimer);
    xrayTimer = 0;
  }
  if (open) {
    renderXray();
    xrayTimer = window.setInterval(renderXray, 220);
  }
  requestAnimationFrame(() => reel.term.fit());
});

for (const btn of document.querySelectorAll<HTMLButtonElement>('[data-skin-btn]')) {
  btn.addEventListener('click', () => {
    const id = btn.dataset.skinBtn;
    if (!isSkinId(id)) return;
    applyChromeSkin(id);
    reel.setSkin(id);
  });
}
