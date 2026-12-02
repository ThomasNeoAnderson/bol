// text-image.js — draws a question (or Yes/No) as a PNG with correct Indian-script
// shaping. Browsers shape Devanagari, Tamil and Kannada correctly; many game
// engines (Unity's text components among them) do not, so the game shows these
// pictures instead of drawing the text itself. Used by the caregiver page and by
// tools/make-labels.mjs.
const FONTS = [
  ['devanagari', 'U+0900-097F, U+200C-200D, U+25CC'], ['tamil', 'U+0B80-0BFF, U+200C-200D, U+25CC'],
  ['kannada', 'U+0C80-0CFF, U+200C-200D, U+25CC']];
let fontsReady = null;
export function loadFonts(base = '') {
  if (!fontsReady) fontsReady = Promise.all(FONTS.map(async ([name, range]) => {
    const f = new FontFace('BolText', `url(${base}/fonts/${name}-bold.woff2)`, { weight: '700', unicodeRange: range });
    document.fonts.add(await f.load());
  }));
  return fontsReady;
}

/** PNG blob of `text`, dark on transparent, wrapped to `maxWidth`, trimmed. */
export async function textToPNG(text, { size = 72, maxWidth = 1400, color = '#1d2733', base = '' } = {}) {
  await loadFonts(base);
  const font = `700 ${size}px BolText, "Segoe UI", "Noto Sans", Arial, sans-serif`;
  const c = document.createElement('canvas'); const x = c.getContext('2d'); x.font = font;
  const lines = []; let line = '';
  for (const w of text.split(/\s+/)) {
    const t = line ? line + ' ' + w : w;
    if (line && x.measureText(t).width > maxWidth) { lines.push(line); line = w; } else line = t;
  }
  if (line) lines.push(line);
  const lh = Math.round(size * 1.45), pad = Math.round(size * 0.25);
  c.width = Math.ceil(Math.max(...lines.map(l => x.measureText(l).width))) + pad * 2;
  c.height = lh * lines.length + pad * 2;
  x.font = font; x.fillStyle = color; x.textBaseline = 'middle'; x.textAlign = 'center';
  lines.forEach((l, i) => x.fillText(l, c.width / 2, pad + lh * i + lh / 2));
  return new Promise(r => c.toBlob(r, 'image/png'));
}
