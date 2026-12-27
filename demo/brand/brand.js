import { mountCumulus3D } from '/brand/cloudterm-mark-3d.js';
const SKINS = {"horizon":{"id":"horizon","name":"Horizon","tagline":"Google Sans Flex on twilight glass — a terminal that does not feel like a terminal","orb":"linear-gradient(135deg, #9cb4e2 0%, #e1c0cf 58%, #c98664 100%)","themeColor":"#b5c9e8","art":"/brand/art/skin-horizon.jpg","frameBg":"#eef3fb","frameInk":"#1e2544","accent":"#b87654","soft":"#8aa4d6","rose":"#d9b0cb","theme":{"background":"transparent","foreground":"#1e2544","cursor":"#b87654","cursorStyle":"bar","fontFamily":"\"Google Sans Flex\", system-ui, -apple-system, sans-serif","fontSize":14,"lineHeight":1.48,"selection":"rgba(178, 128, 194, 0.30)","searchMatch":"rgba(214, 146, 110, 0.55)","link":"#9e6043","palette":["#2c355f","#a64d57","#2b7a75","#9e6839","#3864b0","#8c528e","#327c98","#68749d","#5a6691","#c25a64","#33948d","#b87b45","#4e7fd0","#a668a8","#4697b5","#1e2544"]}},"paper":{"id":"paper","name":"Paper","tagline":"IBM Plex Mono on warm cotton archival stock with vermilion underline caret","orb":"linear-gradient(135deg, #f6f1e7 0%, #e7decb 65%, #c84b31 100%)","themeColor":"#f5f0e6","art":"/brand/art/skin-paper.jpg","frameBg":"#f6f1e7","frameInk":"#1e1b18","accent":"#c84b31","soft":"#9f9484","rose":"#d8b79f","theme":{"background":"transparent","foreground":"#1e1b18","cursor":"#c84b31","cursorStyle":"underline","fontFamily":"\"IBM Plex Mono\", ui-monospace, SFMono-Regular, Menlo, monospace","fontSize":13.5,"lineHeight":1.52,"selection":"rgba(200, 75, 49, 0.20)","searchMatch":"rgba(200, 75, 49, 0.32)","link":"#b53f27","palette":["#1e1b18","#b83c24","#2e6f56","#9a651d","#2b588d","#7b4372","#266c75","#6e655a","#585046","#d64c32","#3a8b6c","#b77b25","#396fb0","#96548b","#338892","#1e1b18"]}},"dusk":{"id":"dusk","name":"Dusk","tagline":"Horizon after sunset — smoked indigo glass with warm amber-copper caret","orb":"linear-gradient(135deg, #1b2244 0%, #3b2a4a 58%, #e29d63 100%)","themeColor":"#121526","art":"/brand/art/skin-dusk.jpg","frameBg":"#121526","frameInk":"#ebe6f4","accent":"#e29d63","soft":"#7d8cc9","rose":"#b283aa","theme":{"background":"transparent","foreground":"#ebe6f4","cursor":"#e29d63","cursorStyle":"bar","fontFamily":"\"Google Sans Flex\", system-ui, -apple-system, sans-serif","fontSize":14,"lineHeight":1.48,"selection":"rgba(226, 157, 99, 0.28)","searchMatch":"rgba(226, 157, 99, 0.42)","link":"#e8ad78","palette":["#252945","#e47c87","#6cc8ba","#e5b173","#86a8ef","#c995de","#7cc7dc","#b4b0c9","#6a6d8e","#f2959f","#89dbce","#f2c48c","#a2bef7","#dbb0ec","#98d8ea","#f5f2fb"]}},"phosphor":{"id":"phosphor","name":"Phosphor","tagline":"Razor-sharp monospace engineering glass on obsidian carbon with ice-cyan block caret","orb":"linear-gradient(135deg, #0b0e12 0%, #17232c 62%, #7cc4ff 100%)","themeColor":"#090c10","art":"/brand/art/skin-phosphor.jpg","frameBg":"#090c10","frameInk":"#e6edf3","accent":"#7cc4ff","soft":"#3a5064","rose":"#56d4c8","theme":{"background":"transparent","foreground":"#e6edf3","cursor":"#7cc4ff","cursorStyle":"block","fontFamily":"\"JetBrains Mono\", ui-monospace, SFMono-Regular, Menlo, monospace","fontSize":13.5,"lineHeight":1.44,"selection":"rgba(124, 196, 255, 0.28)","searchMatch":"rgba(246, 201, 69, 0.40)","link":"#7cc4ff","palette":["#1c2128","#f47067","#57ab5a","#c69026","#539bf5","#b083f0","#39c5cf","#adbac7","#636e7b","#ff938a","#6bc46d","#daaa3f","#6cb6ff","#dcbdfb","#56d4dd","#f0f6fc"]}}};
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
