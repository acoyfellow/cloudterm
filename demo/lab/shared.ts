export type SkinId = 'horizon' | 'paper' | 'dusk' | 'phosphor';

export const LAB_SKINS: Record<SkinId, {
  art: string;
  bg: string;
  ink: string;
  inkSoft: string;
  hairline: string;
  vessel: string;
  vesselEdge: string;
  accent: string;
  dark: boolean;
  theme: {
    background: string;
    foreground: string;
    cursor: string;
    selection: string;
    palette: string[];
  };
}> = {
  horizon: {
    art: '/brand/art/skin-horizon.jpg',
    bg: '#d9e1ef',
    ink: '#1e2544',
    inkSoft: 'rgba(30, 37, 68, 0.72)',
    hairline: 'rgba(30, 37, 68, 0.14)',
    vessel: 'rgba(250, 248, 253, 0.72)',
    vesselEdge: 'rgba(255, 255, 255, 0.78)',
    accent: '#b87654',
    dark: false,
    theme: {
      background: 'transparent',
      foreground: '#1e2544',
      cursor: '#b87654',
      selection: 'rgba(138, 164, 214, 0.34)',
      palette: [
        '#2d375c', '#c24d43', '#2d7a5e', '#a86425', '#3e62b5', '#8a4c91', '#227788', '#d5ddeb',
        '#647194', '#dc5d53', '#389673', '#c27932', '#5278cc', '#a45eac', '#2d93a8', '#151b33',
      ],
    },
  },
  paper: {
    art: '/brand/art/skin-paper.jpg',
    bg: '#f4efe6',
    ink: '#1f1b16',
    inkSoft: 'rgba(31, 27, 22, 0.74)',
    hairline: 'rgba(31, 27, 22, 0.14)',
    vessel: 'rgba(253, 251, 246, 0.88)',
    vesselEdge: 'rgba(255, 255, 255, 0.94)',
    accent: '#c84b31',
    dark: false,
    theme: {
      background: 'transparent',
      foreground: '#1f1b16',
      cursor: '#c84b31',
      selection: 'rgba(200, 75, 49, 0.22)',
      palette: [
        '#2b251e', '#b93822', '#2f6f46', '#9a6416', '#2a5a9a', '#7c3f7c', '#1f6f78', '#e7decb',
        '#6e6456', '#d64c34', '#3d8b59', '#b87c24', '#3b73bd', '#995299', '#2b8a94', '#14110e',
      ],
    },
  },
  dusk: {
    art: '/brand/art/skin-dusk.jpg',
    bg: '#101426',
    ink: '#eef1fb',
    inkSoft: 'rgba(238, 241, 251, 0.76)',
    hairline: 'rgba(238, 241, 251, 0.14)',
    vessel: 'rgba(14, 18, 34, 0.84)',
    vesselEdge: 'rgba(255, 255, 255, 0.14)',
    accent: '#e29d63',
    dark: true,
    theme: {
      background: 'transparent',
      foreground: '#eef1fb',
      cursor: '#e29d63',
      selection: 'rgba(226, 157, 99, 0.28)',
      palette: [
        '#2b3354', '#f07178', '#7cd992', '#f2c179', '#82aaff', '#c792ea', '#7fdbca', '#cfd7ee',
        '#69759e', '#ff8b92', '#9ae8ac', '#ffd594', '#a1c2ff', '#dbb0ff', '#a3eee0', '#ffffff',
      ],
    },
  },
  phosphor: {
    art: '/brand/art/skin-phosphor.jpg',
    bg: '#0b0e12',
    ink: '#e4ebf2',
    inkSoft: 'rgba(228, 235, 242, 0.72)',
    hairline: 'rgba(228, 235, 242, 0.13)',
    vessel: 'rgba(11, 14, 18, 0.90)',
    vesselEdge: 'rgba(124, 196, 255, 0.16)',
    accent: '#7cc4ff',
    dark: true,
    theme: {
      background: 'transparent',
      foreground: '#e4ebf2',
      cursor: '#7cc4ff',
      selection: 'rgba(124, 196, 255, 0.26)',
      palette: [
        '#1b222c', '#f47067', '#6bc46d', '#e3b341', '#6cb6ff', '#dcbdfb', '#76e3ea', '#cdd9e5',
        '#636e7b', '#ff938a', '#8ddb8c', '#f0c965', '#96d0ff', '#e8d4ff', '#9bf0f7', '#ffffff',
      ],
    },
  },
};

export function wireLabSkins(
  initial: SkinId,
  onChange: (skin: SkinId) => void,
): SkinId {
  const q = new URLSearchParams(location.search).get('skin') as SkinId | null;
  const ssr = document.documentElement.dataset.skin as SkinId | undefined;
  let active: SkinId = q && q in LAB_SKINS
    ? q
    : ssr && ssr in LAB_SKINS
      ? ssr
      : initial;
  const artEl = document.getElementById('backdrop-art');

  const apply = (id: SkinId) => {
    active = id;
    document.documentElement.setAttribute('data-skin', id);
    if (artEl) artEl.style.backgroundImage = `url(${LAB_SKINS[id].art})`;
    for (const btn of document.querySelectorAll<HTMLButtonElement>('[data-skin-btn]')) {
      btn.classList.toggle('active', btn.dataset.skinBtn === id);
    }
    onChange(id);
  };

  for (const btn of document.querySelectorAll<HTMLButtonElement>('[data-skin-btn]')) {
    btn.addEventListener('click', () => {
      const id = btn.dataset.skinBtn as SkinId | undefined;
      if (id && id in LAB_SKINS) apply(id);
    });
  }

  apply(active);
  return active;
}
