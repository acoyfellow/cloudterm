const NAV_ITEMS = [
  { href: '/', label: 'demo', match: (p: string) => p === '/' || p === '/index.html' || p.startsWith('/lab') },
  { href: '/docs', label: 'docs', match: (p: string) => p === '/docs' || p.startsWith('/docs/') },
];

const GITHUB_URL = ['https:', '', 'github.com', 'acoyfellow', 'cloudterm'].join('/');
const ECOSYSTEM_SITES = [
  { href: "https://cosm.customer0.dev/", label: "Front Door" },
  { href: "https://cosm-ui.customer0.dev/", label: "Engine" },
  { href: "https://cosmic.customer0.dev/", label: "Chat / MCP" },
  { href: "https://cosmic.customer0.dev/browser", label: "Browser" },
  { href: "https://cloudterm.customer0.dev/", label: "Terminal", active: true },
  { href: "https://prove.customer0.dev", label: "Prove" },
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

function injectNavStyles(): void {
  if (document.getElementById('cloudterm-nav-css')) return;
  const link = document.createElement('link');
  link.id = 'cloudterm-nav-css';
  link.rel = 'stylesheet';
  link.href = '/nav.css';
  document.head.append(link);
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
