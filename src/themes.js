export const DEFAULT_THEME_ID = 'tactical';
export const THEME_STORAGE_KEY = 'bunker_theme';

export const BUNKER_THEMES = [
  {
    id: 'tactical',
    name: 'Taktik Sığınak',
    subtitle: 'Obsidyen Kömür & Kehribar (Ana Tema)',
    swatches: ['#0d0f12', '#181c21', '#f59e0b', '#22c55e'],
    themeColor: '#0d0f12',
  },
  {
    id: 'oled',
    name: 'Gece Yarısı OLED',
    subtitle: 'Saf Siyah & Yüzen Zümrüt Paneller',
    swatches: ['#050607', '#111318', '#10b981', '#e4e4e7'],
    themeColor: '#050607',
  },
  {
    id: 'espresso',
    name: 'Sıcak Kahve & Kömür',
    subtitle: 'Espresso, Krem & Terracotta',
    swatches: ['#15110f', '#231c19', '#e07a5f', '#81b29a'],
    themeColor: '#15110f',
  },
  {
    id: 'nordic',
    name: 'Buz & Çelik',
    subtitle: 'Arduvaz Koyu & Buz Mavisi',
    swatches: ['#0d131c', '#16202c', '#38bdf8', '#4ade80'],
    themeColor: '#0d131c',
  },
  {
    id: 'cyber_magenta',
    name: 'Cyber Magenta',
    subtitle: 'Neon Pembe & Elektrik Moru Gece',
    swatches: ['#0b0514', '#1b0a33', '#ff1e8e', '#a855f7'],
    themeColor: '#0b0514',
  },
  {
    id: 'cosmic_amethyst',
    name: 'Kozmik Ametist',
    subtitle: 'Derin Ametist Mor & Lila Pembe Işıltı',
    swatches: ['#150b2e', '#24124a', '#e879f9', '#7c3aed'],
    themeColor: '#150b2e',
  },
  {
    id: 'blood_orange_neon',
    name: 'Kan Kırmızısı Neon',
    subtitle: 'Koyu Kızıl-Turuncu Geçiş & Kusursuz Neon Parlama',
    swatches: ['#0d0507', '#270e07', '#ff2e4c', '#ff7a18'],
    themeColor: '#0d0507',
  },
];

const VALID_THEME_IDS = new Set(BUNKER_THEMES.map((t) => t.id));

export function normalizeThemeId(id) {
  return VALID_THEME_IDS.has(id) ? id : DEFAULT_THEME_ID;
}

export function loadSavedTheme() {
  try {
    return normalizeThemeId(localStorage.getItem(THEME_STORAGE_KEY));
  } catch {
    return DEFAULT_THEME_ID;
  }
}

export function applyTheme(themeId) {
  const valid = normalizeThemeId(themeId);
  document.documentElement.dataset.theme = valid;
  const meta = document.querySelector('meta[name="theme-color"]');
  const found = BUNKER_THEMES.find((t) => t.id === valid);
  if (meta && found) {
    meta.setAttribute('content', found.themeColor);
  }
  if (found && typeof window !== 'undefined' && window.bunkerDesktop?.setTitleBarColors) {
    window.bunkerDesktop.setTitleBarColors({
      color: found.themeColor,
      symbolColor: '#d8dee9',
    });
  }
  try {
    localStorage.setItem(THEME_STORAGE_KEY, valid);
  } catch {}
  return valid;
}
