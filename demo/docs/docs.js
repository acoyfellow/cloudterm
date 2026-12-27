const ARTS = {
  horizon: { art: '/brand/art/skin-horizon.jpg', color: '#b5c9e8' },
  paper: { art: '/brand/art/skin-paper.jpg', color: '#f5f0e6' },
  dusk: { art: '/brand/art/skin-dusk.jpg', color: '#121526' },
  phosphor: { art: '/brand/art/skin-phosphor.jpg', color: '#090c10' },
};
const artEl = document.getElementById('backdrop-art');
const markEl = document.getElementById('brand-mark');
const meta = document.querySelector('meta[name="theme-color"]');
const buttons = [...document.querySelectorAll('[data-skin-btn]')];

function applySkin(id) {
  const key = ARTS[id] ? id : 'horizon';
  document.documentElement.dataset.skin = key;
  artEl.style.backgroundImage = 'url("' + ARTS[key].art + '")';
  if (markEl && 'src' in markEl) markEl.src = '/brand/mark-' + key + '.svg';
  meta?.setAttribute('content', ARTS[key].color);
  for (const b of buttons) b.classList.toggle('active', b.dataset.skinBtn === key);
  try { localStorage.setItem('cloudterm:skin', key); } catch {}
}

for (const b of buttons) b.onclick = () => applySkin(b.dataset.skinBtn);
const q = new URLSearchParams(location.search).get('skin');
const ssr = document.documentElement.dataset.skin;
applySkin(q || ssr || 'horizon');

const KW = new Set([
  'import', 'from', 'export', 'const', 'let', 'var', 'await', 'async', 'function',
  'interface', 'type', 'readonly', 'new', 'return', 'true', 'false', 'null', 'void',
  'npm', 'bun', 'pnpm', 'install', 'add',
]);
const TYPES = new Set([
  'Theme', 'MountOptions', 'Terminal', 'SearchOptions', 'SearchMatch', 'CommandBlock',
  'AutoHeightOptions', 'TerminalSnapshot', 'WaitForOptions', 'Uint8Array', 'HTMLElement',
  'Promise', 'Partial', 'RegExp', 'WebSocket', 'TextDecoder', 'string', 'number', 'boolean',
]);

function escHtml(s) {
  return s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}

function highlightCode(src) {
  let out = '';
  let i = 0;
  const n = src.length;
  const isIdentStart = (c) => (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || c === '_' || c === '$';
  const isIdent = (c) => isIdentStart(c) || (c >= '0' && c <= '9') || c === '-';
  const isDigit = (c) => c >= '0' && c <= '9';
  while (i < n) {
    const ch = src[i];
    if (ch === "'" || ch === '"' || ch === '`') {
      const q = ch;
      let j = i + 1;
      while (j < n && src[j] !== q) {
        if (src[j] === '\\') j++;
        j++;
      }
      if (j < n) j++;
      out += '<span class="tok-str">' + escHtml(src.slice(i, j)) + '</span>';
      i = j;
      continue;
    }
    if (ch === '-' && src[i + 1] === '-') {
      let j = i + 2;
      while (j < n && isIdent(src[j])) j++;
      out += '<span class="tok-var">' + escHtml(src.slice(i, j)) + '</span>';
      i = j;
      continue;
    }
    if (ch === '#' && i + 1 < n && isIdent(src[i + 1])) {
      let j = i + 1;
      while (j < n && isIdent(src[j])) j++;
      out += '<span class="tok-num">' + escHtml(src.slice(i, j)) + '</span>';
      i = j;
      continue;
    }
    if (isDigit(ch) && (i === 0 || !isIdent(src[i - 1]))) {
      let j = i + 1;
      while (j < n && (isDigit(src[j]) || src[j] === '.' || src[j] === '_')) j++;
      out += '<span class="tok-num">' + escHtml(src.slice(i, j)) + '</span>';
      i = j;
      continue;
    }
    if (isIdentStart(ch)) {
      let j = i + 1;
      while (j < n && isIdent(src[j])) j++;
      const word = src.slice(i, j);
      if (KW.has(word)) out += '<span class="tok-kw">' + escHtml(word) + '</span>';
      else if (TYPES.has(word)) out += '<span class="tok-type">' + escHtml(word) + '</span>';
      else if (src[j] === '(') out += '<span class="tok-fn">' + escHtml(word) + '</span>';
      else if (src[j] === ':' || (src[j] === '?' && src[j + 1] === ':')) out += '<span class="tok-prop">' + escHtml(word) + '</span>';
      else out += escHtml(word);
      i = j;
      continue;
    }
    out += escHtml(ch);
    i++;
  }
  return out;
}

for (const el of document.querySelectorAll('pre code')) {
  const raw = el.textContent ?? '';
  el.dataset.raw = raw;
  el.innerHTML = highlightCode(raw);
}

for (const btn of document.querySelectorAll('[data-copy]')) {
  btn.onclick = async () => {
    const codeEl = btn.parentElement?.querySelector('code');
    const code = codeEl?.dataset.raw ?? codeEl?.textContent ?? '';
    try {
      await navigator.clipboard.writeText(code);
      btn.textContent = 'copied';
      setTimeout(() => { btn.textContent = 'copy'; }, 1200);
    } catch {}
  };
}
