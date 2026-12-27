const ARTS = {
  horizon: '/brand/art/skin-horizon.jpg',
  paper: '/brand/art/skin-paper.jpg',
  dusk: '/brand/art/skin-dusk.jpg',
  phosphor: '/brand/art/skin-phosphor.jpg',
};
const artEl = document.getElementById('backdrop-art');
const pathEl = document.getElementById('missing-path');
pathEl.textContent = '$ GET ' + location.pathname;
function apply(skin) {
  const key = ARTS[skin] ? skin : 'horizon';
  document.documentElement.dataset.skin = key;
  artEl.style.backgroundImage = 'url("' + ARTS[key] + '")';
}
apply(document.documentElement.dataset.skin || 'horizon');
window.addEventListener('cloudterm:skin', (e) => apply(e.detail?.skin));
