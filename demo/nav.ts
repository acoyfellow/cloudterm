const NAV_ITEMS = [
  { href: '/', label: 'demo', match: (p: string) => p === '/' || p === '/index.html' || p.startsWith('/lab') },
  { href: '/docs', label: 'docs', match: (p: string) => p === '/docs' || p.startsWith('/docs/') },
];

const GITHUB_URL = ['https:', '', 'github.com', 'acoyfellow', 'cloudterm'].join('/');
const ECOSYSTEM_SITES = [
  { href: "https://cosm.customer0.dev/", label: "Front Door" },
  { href: "https://cosm-ui.customer0.dev/", label: "Engine" },
  { href: "https://cosmic.customer0.dev/", label: "Chat / MCP" },
  { href: "https://cloudterm.customer0.dev/", label: "Terminal", active: true },
  { href: "https://coey.dev/cosm", label: "Story" },
] as const;

const ECOSYSTEM_SOURCES = [
  { href: "https://spore.customer0.dev/acoyfellow/cloudterm", label: "Spore" },
  { href: "https://github.com/acoyfellow/cloudterm", label: "GitHub" },
] as const;

const SKINS = ['horizon', 'paper', 'dusk', 'phosphor'] as const;

const GITHUB_SVG = `<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">`
  + `<path d="M12 1.5C6.2 1.5 1.5 6.2 1.5 12c0 4.64 3.01 8.58 7.18 9.97.52.1.72-.23.72-.5 0-.25-.01-1.08-.01-1.96-2.92.63-3.54-1.24-3.54-1.24-.48-1.21-1.17-1.54-1.17-1.54-.95-.65.07-.64.07-.64 1.06.07 1.61 1.09 1.61 1.09.94 1.61 2.46 1.14 3.06.87.09-.68.37-1.14.67-1.4-2.33-.26-4.78-1.17-4.78-5.19 0-1.15.41-2.08 1.08-2.82-.11-.26-.47-1.34.1-2.79 0 0 .88-.28 2.89 1.08a10.1 10.1 0 0 1 5.26 0c2-1.36 2.88-1.08 2.88-1.08.58 1.45.21 2.53.11 2.79.67.74 1.08 1.67 1.08 2.82 0 4.03-2.46 4.92-4.8 5.18.38.33.71.97.71 1.95 0 1.41-.01 2.55-.01 2.9 0 .28.19.61.72.5A10.5 10.5 0 0 0 22.5 12C22.5 6.2 17.8 1.5 12 1.5Z" />`
  + `</svg>`;

const NAV_CSS = `
html {
  scrollbar-gutter: stable;
}
* {
  scrollbar-width: thin;
  scrollbar-color: var(--hairline, rgba(30, 37, 68, 0.24)) transparent;
}
::-webkit-scrollbar {
  width: 7px;
  height: 7px;
}
::-webkit-scrollbar-track {
  background: transparent;
}
::-webkit-scrollbar-thumb {
  background: var(--hairline, rgba(30, 37, 68, 0.24));
  border-radius: 999px;
  border: 1.5px solid transparent;
  background-clip: padding-box;
}
::-webkit-scrollbar-thumb:hover {
  background: var(--ink-soft, rgba(30, 37, 68, 0.48));
  border: 1.5px solid transparent;
  background-clip: padding-box;
}
::-webkit-scrollbar-corner {
  background: transparent;
}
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
}
cloudterm-nav .ct-nav-left,
cloudterm-nav .ct-nav-right {
  display: flex;
  align-items: center;
  gap: 16px;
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
  display: inline-flex;
  align-items: center;
  min-height: 28px;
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
  gap: 12px;
  font-size: 13px;
  line-height: 1.2;
}
cloudterm-nav .ct-links a {
  display: inline-flex;
  align-items: center;
  min-height: 28px;
  padding: 0 3px;
  color: var(--ink, #1e2544);
  opacity: 0.78;
  text-decoration: none;
  transition: opacity 140ms ease;
  white-space: nowrap;
}
cloudterm-nav .ct-links a:hover,
cloudterm-nav .ct-links a.active {
  opacity: 1;
}
cloudterm-nav .ct-links a.active {
  font-weight: 560;
}
cloudterm-nav .ct-gh-link {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  border-radius: 7px;
  color: var(--ink-soft, rgba(30, 37, 68, 0.72));
  text-decoration: none;
  transition: color 140ms ease, transform 140ms ease;
  flex: none;
}
cloudterm-nav .ct-gh-link:hover {
  color: var(--ink, #1e2544);
  transform: scale(1.06);
}
cloudterm-nav .ct-extras {
  display: inline-flex;
  align-items: center;
  gap: 8px;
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
  animation-duration: 240ms;
  animation-timing-function: cubic-bezier(0.22, 1, 0.36, 1);
}
@media (prefers-reduced-motion: reduce) {
  ::view-transition-old(root),
  ::view-transition-new(root) {
    animation-duration: 1ms;
  }
}
@media (max-width: 640px) {
  cloudterm-nav .ct-nav-left,
  cloudterm-nav .ct-nav-right {
    gap: 12px;
  }
  cloudterm-nav .ct-links {
    gap: 12px;
    font-size: 12.5px;
  }
}

.ct-eco-ring {
  position: relative;
  z-index: 2;
  flex: none;
  width: 100%;
  max-width: 1228px;
  margin: 0 auto;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 4px 14px;
  padding: 2px 2px 0;
  font-family: "Google Sans Flex", -apple-system, BlinkMacSystemFont, sans-serif;
  font-size: 11.5px;
  line-height: 1.4;
  color: var(--ink-muted, rgba(30, 37, 68, 0.56));
  box-sizing: border-box;
}
.ct-eco-group {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 10px;
  min-width: 0;
  max-width: 100%;
}
.ct-eco-label {
  font-size: 10px;
  font-weight: 600;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--ink-muted, rgba(30, 37, 68, 0.56));
  opacity: 0.85;
  margin-right: 2px;
  user-select: none;
}
.ct-eco-ring a {
  color: var(--ink-soft, rgba(30, 37, 68, 0.72));
  text-decoration: none;
  opacity: 0.78;
  white-space: nowrap;
  transition: opacity 140ms ease, color 140ms ease;
}
.ct-eco-ring a:hover,
.ct-eco-ring a:focus-visible {
  color: var(--ink, #1e2544);
  opacity: 1;
  text-decoration: underline;
  text-underline-offset: 3px;
  text-decoration-color: var(--accent-soft, rgba(184, 118, 84, 0.55));
}
.ct-eco-ring a.ct-eco-active {
  color: var(--ink, #1e2544);
  opacity: 0.96;
  font-weight: 560;
}
.ct-eco-ring a.ct-eco-active::before {
  content: "";
  display: inline-block;
  width: 5px;
  height: 5px;
  border-radius: 999px;
  background: var(--accent, #b87654);
  margin-right: 5px;
  vertical-align: 1px;
}
.ct-eco-sep {
  opacity: 0.36;
  user-select: none;
}
@media (max-width: 640px) {
  .ct-eco-ring {
    font-size: 11px;
    gap: 3px 10px;
  }
  .ct-eco-group {
    gap: 2px 8px;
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


function ensureEcosystemRing(): void {
  if (document.querySelector(".ct-eco-ring")) return;
  const footer = document.createElement("footer");
  footer.className = "ct-eco-ring";
  footer.setAttribute("aria-label", "COSM ecosystem");

  const buildGroup = (items: ReadonlyArray<{ href: string; label: string; active?: boolean }>, prefix?: string) => {
    const group = document.createElement("nav");
    group.className = "ct-eco-group";
    group.setAttribute("aria-label", prefix ? "COSM sites" : "Source links");
    if (prefix) {
      const label = document.createElement("span");
      label.className = "ct-eco-label";
      label.textContent = prefix;
      group.append(label);
    }
    items.forEach((item, idx) => {
      if (idx > 0) {
        const sep = document.createElement("span");
        sep.className = "ct-eco-sep";
        sep.setAttribute("aria-hidden", "true");
        sep.textContent = "·";
        group.append(sep);
      }
      const a = document.createElement("a");
      a.href = item.href;
      a.textContent = item.label;
      if (item.active) {
        a.className = "ct-eco-active";
        a.setAttribute("aria-current", "page");
      } else {
        a.target = "_blank";
        a.rel = "noopener noreferrer";
      }
      group.append(a);
    });
    return group;
  };

  footer.append(buildGroup(ECOSYSTEM_SITES, "COSM"), buildGroup(ECOSYSTEM_SOURCES));
  document.body?.append(footer);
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

    const gh = document.createElement('a');
    gh.className = 'ct-gh-link';
    gh.href = GITHUB_URL;
    gh.target = '_blank';
    gh.rel = 'noreferrer';
    gh.title = 'GitHub';
    gh.setAttribute('aria-label', 'GitHub repository');
    gh.innerHTML = GITHUB_SVG;
    right.append(gh);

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
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', ensureEcosystemRing, { once: true });
    } else {
      ensureEcosystemRing();
    }
  }
}

if (!customElements.get('cloudterm-nav')) {
  customElements.define('cloudterm-nav', CloudtermNav);
}

if ('serviceWorker' in navigator && location.protocol === 'https:') {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  }, { once: true });
}
