// Regenerates public/labels/{lang}-{yes|no}.png from Bol's own Yes/No words,
// using the same text-image.js as the caregiver page (run in headless Chromium).
//   node tools/make-labels.mjs     (needs playwright, e.g. from the repo's tests/)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); } catch (e) { ({ chromium } = require(path.join(HERE, '../../tests/node_modules/playwright-core'))); }
const { createServer } = await import('../server.mjs');
const { server } = createServer({ dataFile: path.join(fs.mkdtempSync('/tmp/lbl-'), 's.json') });
await new Promise(r => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;
const b = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
const p = await b.newPage(); await p.goto(base + '/');
for (const lang of ['en', 'hi', 'ta', 'kn']) {
  const o = await (await fetch(`${base}/api/options?lang=${lang}`)).json();
  for (const k of ['yes', 'no']) {
    const text = o[k].text.charAt(0).toUpperCase() + o[k].text.slice(1);
    const b64 = await p.evaluate(async t => {
      const { textToPNG } = await import('/text-image.js');
      const blob = await textToPNG(t, { size: 96 });
      return btoa(String.fromCharCode(...new Uint8Array(await blob.arrayBuffer())));
    }, text);
    fs.writeFileSync(path.join(HERE, '..', 'public', 'labels', `${lang}-${k}.png`), Buffer.from(b64, 'base64'));
    console.log(lang, k, text);
  }
}
await b.close(); server.close();
