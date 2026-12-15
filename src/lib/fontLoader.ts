/**
 * On-demand loader for secondary Persian editor/letterhead fonts.
 *
 * Keeps initial app boot lightweight (only Vazirmatn loads on startup) while
 * ensuring all 12 secondary Persian fonts are fetched cleanly when the user
 * opens the editor, letterhead modal, or exports a PDF with a custom font.
 */

const SECONDARY_FONT_URLS: Record<string, string> = {
  google: 'https://fonts.googleapis.com/css2?family=Lalezar&family=Markazi+Text:wght@400..700&family=Noto+Nastaliq+Urdu:wght@400..700&family=Rubik:wght@300..800&display=swap',
  Sahel: 'https://cdn.jsdelivr.net/gh/rastikerdar/sahel-font@v3.0.0/dist/font-face.css',
  Estedad: 'https://cdn.jsdelivr.net/gh/rastikerdar/estedad@v0.11.0/dist/font-face.css',
  Gandom: 'https://cdn.jsdelivr.net/gh/rastikerdar/gandom-font@v1.0.0/dist/font-face.css',
  Shabnam: 'https://cdn.jsdelivr.net/gh/rastikerdar/shabnam-font@v5.0.1/dist/font-face.css',
  Samim: 'https://cdn.jsdelivr.net/gh/rastikerdar/samim-font@v4.0.5/dist/font-face.css',
  Parastoo: 'https://cdn.jsdelivr.net/gh/rastikerdar/parastoo-font@v1.0.0-alpha5/dist/font-face.css',
  Tanha: 'https://cdn.jsdelivr.net/gh/rastikerdar/tanha-font@v0.10.0/dist/font-face.css',
};

const injectedKeys = new Set<string>();

function injectStylesheet(key: string, href: string): void {
  if (typeof document === 'undefined' || injectedKeys.has(key)) return;
  injectedKeys.add(key);
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = href;
  link.setAttribute('data-kateb-font', key);
  document.head.appendChild(link);
}

/** Loads the stylesheet for a single Persian font family if needed. */
export function ensureFontStylesheet(cssFamily: string): void {
  const family = (cssFamily || '').split(',')[0].trim();
  if (!family || family === 'Vazirmatn' || family === 'Tahoma') return;

  if (
    family === 'Lalezar' ||
    family === 'Markazi Text' ||
    family === 'Noto Nastaliq Urdu' ||
    family === 'Rubik'
  ) {
    injectStylesheet('google', SECONDARY_FONT_URLS.google);
    return;
  }

  const url = SECONDARY_FONT_URLS[family];
  if (url) injectStylesheet(family, url);
}

/** Loads all secondary Persian fonts (called lazily when opening Editor or Letterhead picker). */
export function loadAllSecondaryFonts(): void {
  for (const [key, url] of Object.entries(SECONDARY_FONT_URLS)) {
    injectStylesheet(key, url);
  }
}
