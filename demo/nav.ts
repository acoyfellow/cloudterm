const NAV_ITEMS = [
  { href: '/', label: 'demo', match: (p: string) => p === '/' || p === '/index.html' },
  { href: '/pi', label: 'pi', match: (p: string) => p === '/pi' || p.startsWith('/pi/') },
  { href: '/repl', label: 'repl', match: (p: string) => p === '/repl' || p.startsWith('/repl/') },
  { href: '/tui', label: 'tui', match: (p: string) => p === '/tui' || p.startsWith('/tui/') },
  { href: '/docs', label: 'docs', match: (p: string) => p === '/docs' || p.startsWith('/docs/') },
];

const GITHUB_URL = ['https:', '', 'github.com', 'acoyfellow', 'cloudterm'].join('/');
const SKINS = ['horizon', 'paper', 'dusk', 'phosphor'] as const;

const NAV_CSS = `
cloudterm-nav {
  display: block;
  width: 100%;
  max-width: 1228px;
  margin: 0 auto;
  min-height: 36px;
  position: relative;
  z-index: 10;
  font-family: 'Google Sans Flex', -apple-system, BlinkMacSystemFont, sans-serif;
}
cloudterm-nav .ct-nav {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  min-height: 36px;
  padding: 0;
  margin: 0;
  flex-wrap: wrap;
}
cloudterm-nav .ct-nav-left,
cloudterm-nav .ct-nav-right {
  display: flex;
  align-items: center;
  gap: 16px;
  flex-wrap: wrap;
  min-width: 0;
}
cloudterm-nav .ct-brand-group {
  display: inline-flex;
  align-items: center;
  gap: 9px;
  flex: none;
}
cloudterm-nav .ct-logo-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 0;
  margin: 0;
  width: 24px;
  height: 24px;
  border: 0;
  background: transparent;
  color: var(--ink, #1e2544);
  cursor: pointer;
  border-radius: 6px;
  transition: transform 160ms cubic-bezier(0.22, 1, 0.36, 1);
}
cloudterm-nav .ct-logo-btn:hover {
  transform: scale(1.09);
}
cloudterm-nav .ct-logo-btn:active {
  transform: scale(0.92);
}
cloudterm-nav .ct-brand-mark {
  width: 24px;
  height: 24px;
  display: block;
  flex: none;
}
cloudterm-nav .ct-brand-link {
  text-decoration: none;
  color: var(--ink, #1e2544);
  font-weight: 560;
  font-size: 15.5px;
  letter-spacing: -0.02em;
  line-height: 1;
}
cloudterm-nav .ct-links {
  display: inline-flex;
  align-items: center;
  gap: 14px;
  font-size: 13px;
  line-height: 1.2;
}
cloudterm-nav .ct-links a {
  color: var(--ink-soft, rgba(30, 37, 68, 0.72));
  text-decoration: none;
  transition: color 140ms ease;
  white-space: nowrap;
}
cloudterm-nav .ct-links a:hover {
  color: var(--ink, #1e2544);
}
cloudterm-nav .ct-links a.active {
  color: var(--ink, #1e2544);
  font-weight: 560;
}
cloudterm-nav .ct-extras {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
cloudterm-nav .ct-extras:empty {
  display: none;
}
cloudterm-nav .ct-skin-proxy {
  display: none !important;
}
body,
.vessel,
.backdrop-art {
  transition: background-color 360ms ease, color 260ms ease, border-color 300ms ease, opacity 360ms ease;
}
::view-transition-old(root),
::view-transition-new(root) {
  animation-duration: 360ms;
  animation-timing-function: cubic-bezier(0.22, 1, 0.36, 1);
}
@media (prefers-reduced-motion: reduce) {
  ::view-transition-old(root),
  ::view-transition-new(root) {
    animation-duration: 1ms;
  }
}
@media (max-width: 640px) {
  cloudterm-nav .ct-nav {
    gap: 8px 12px;
  }
  cloudterm-nav .ct-nav-left,
  cloudterm-nav .ct-nav-right {
    gap: 10px;
  }
  cloudterm-nav .ct-links {
    gap: 10px;
    font-size: 12.5px;
  }
}
`;

function injectNavStyles(): void {
  if (document.getElementById('cloudterm-nav-css')) return;
  const style = document.createElement('style');
  style.id = 'cloudterm-nav-css';
  style.textContent = NAV_CSS;
  document.head.append(style);
}

function pickRandomSkin(current: string): string {
  const pool = SKINS.filter((s) => s !== current);
  return pool[Math.floor(Math.random() * pool.length)] ?? 'horizon';
}

class CloudtermNav extends HTMLElement {
  private rendered = false;

  connectedCallback(): void {
    if (this.rendered) return;
    this.rendered = true;
    injectNavStyles();

    const extras = [...this.childNodes];
    const pathname = location.pathname;
    const defaultSkin = this.getAttribute('skin') || document.documentElement.dataset.skin || 'horizon';

    const header = document.createElement('header');
    header.className = 'ct-nav';

    const left = document.createElement('div');
    left.className = 'ct-nav-left';

    const brandGroup = document.createElement('div');
    brandGroup.className = 'ct-brand-group';

    const logoBtn = document.createElement('button');
    logoBtn.type = 'button';
    logoBtn.className = 'ct-logo-btn';
    logoBtn.title = 'Click for a random theme';
    logoBtn.setAttribute('aria-label', 'Switch to a random theme');
    logoBtn.innerHTML = `<svg class="ct-brand-mark" id="brand-mark" viewBox="0 0 512 512" fill="none" aria-hidden="true">`
      + `<rect data-r0 x="148" y="106" width="228" height="72" rx="36" fill="#8aa4d6" />`
      + `<rect data-r1 x="64" y="218" width="384" height="76" rx="38" fill="currentColor" />`
      + `<rect data-r2 x="108" y="334" width="212" height="72" rx="36" fill="currentColor" />`
      + `<circle data-dot cx="380" cy="370" r="36" fill="var(--accent, #b87654)" />`
      + `</svg>`;

    const brandLink = document.createElement('a');
    brandLink.className = 'ct-brand-link';
    brandLink.href = '/';
    brandLink.textContent = 'cloudterm';

    brandGroup.append(logoBtn, brandLink);

    const links = document.createElement('nav');
    links.className = 'ct-links';
    links.setAttribute('aria-label', 'Primary');
    for (const item of NAV_ITEMS) {
      const a = document.createElement('a');
      a.href = item.href;
      a.textContent = item.label;
      if (item.match(pathname)) {
        a.classList.add('active');
        a.setAttribute('aria-current', 'page');
      }
      links.append(a);
    }
    const gh = document.createElement('a');
    gh.href = GITHUB_URL;
    gh.target = '_blank';
    gh.rel = 'noreferrer';
    gh.textContent = 'github';
    links.append(gh);

    left.append(brandGroup, links);

    const right = document.createElement('div');
    right.className = 'ct-nav-right';

    const extrasWrap = document.createElement('div');
    extrasWrap.className = 'ct-extras';
    for (const node of extras) {
      if (node.nodeType === 3 && !(node.textContent || '').trim()) continue;
      extrasWrap.append(node);
    }
    if (extrasWrap.childNodes.length > 0) right.append(extrasWrap);

    const proxyWrap = document.createElement('div');
    proxyWrap.className = 'ct-skin-proxy';
    proxyWrap.setAttribute('aria-hidden', 'true');
    const proxyBtns = new Map<string, HTMLButtonElement>();
    for (const s of SKINS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.hidden = true;
      btn.tabIndex = -1;
      btn.className = s === defaultSkin ? 'skin-orb active' : 'skin-orb';
      btn.dataset.skinBtn = s;
      proxyBtns.set(s, btn);
      proxyWrap.append(btn);
    }
    right.append(proxyWrap);

    logoBtn.addEventListener('click', () => {
      const cur = document.documentElement.dataset.skin || defaultSkin;
      const next = pickRandomSkin(cur);
      document.cookie = `cloudterm_skin=${next}; path=/; max-age=31536000; samesite=lax`;
      try { localStorage.setItem('cloudterm:skin', next); } catch {}
      const apply = () => {
        proxyBtns.get(next)?.click();
        if (document.documentElement.dataset.skin !== next) {
          document.documentElement.dataset.skin = next;
        }
        window.dispatchEvent(new CustomEvent('cloudterm:skin', { detail: { skin: next } }));
      };
      const docWithVt = document as Document & {
        startViewTransition?: (cb: () => void) => unknown;
      };
      if (typeof docWithVt.startViewTransition === 'function') {
        docWithVt.startViewTransition(apply);
      } else {
        apply();
      }
    });

    header.append(left, right);
    this.textContent = '';
    this.append(header);
  }
}

if (!customElements.get('cloudterm-nav')) {
  customElements.define('cloudterm-nav', CloudtermNav);
}
