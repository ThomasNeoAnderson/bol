// End-to-end tests for Bol, run in headless Chromium.
//
//   cd tests && npm install && node e2e.mjs
//   (set CHROME_PATH to use a specific Chromium build)
//
// The test starts its own static server for the repo, so nothing else is
// needed. Headless Chromium has NO speech voices, which is useful: it proves
// the "never fail silently" fallbacks work.

import { chromium } from 'playwright-core';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FIX = path.join(ROOT, 'tests', 'fixtures');
const OUT = process.env.TEST_OUT || path.join(ROOT, 'tests', 'output');
fs.mkdirSync(OUT, { recursive: true });

// ------------------------------------------------------------ test server ---
let swSuffix = '';            // appended to sw.js to simulate a new release
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml', '.webp': 'image/webp',
  '.woff2': 'font/woff2' };
const server = http.createServer((req, res) => {
  const url = decodeURIComponent(req.url.split('?')[0]);
  if (url === '/__blank') { res.writeHead(200, { 'content-type': 'text/html' }); return res.end('<!doctype html><title>blank</title>'); }
  const file = path.join(ROOT, url === '/' ? 'index.html' : url);
  if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end(); }
  let body = fs.readFileSync(file);
  if (url === '/sw.js' && swSuffix) body = Buffer.concat([body, Buffer.from(swSuffix)]);
  res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' });
  res.end(body);
});
await new Promise(r => server.listen(0, r));
const BASE = `http://localhost:${server.address().port}`;

const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});

// -------------------------------------------------------------- framework ---
const results = [];
async function test(name, fn) {
  const ctx = await browser.newContext({ viewport: { width: 800, height: 1000 }, acceptDownloads: true });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  try {
    await fn({ page, ctx, errors });
    if (errors.length) throw new Error('page errors: ' + errors.join(' | '));
    results.push([true, name]); console.log('  ✓', name);
  } catch (e) {
    results.push([false, name, e.message]); console.log('  ✗', name, '\n     ', e.message.split('\n')[0]);
    await page.screenshot({ path: path.join(OUT, `fail-${results.length}.png`) }).catch(() => {});
  } finally {
    await ctx.close();
  }
}
const assert = (cond, msg) => { if (!cond) throw new Error(msg); };
const eq = (a, b, msg) => assert(JSON.stringify(a) === JSON.stringify(b), `${msg}: expected ${JSON.stringify(b)}, got ${JSON.stringify(a)}`);

/** Open the app fresh and pick a language on the first-run screen. */
async function open(page, lang = 'en') {
  await page.goto(BASE + '/');
  await page.waitForSelector('.lang-btn');
  await page.click(`.lang-btn[lang=${lang}]`);
  await page.waitForSelector('#grid .sym');
}
const gridLabels = page => page.$$eval('#grid .sym:not(.empty)', els => els.map(e => e.getAttribute('aria-label')));
const status = page => page.textContent('#status .status-text').catch(() => '');
async function enterCaregiver(page, pin = '1234', create = true) {
  await page.click('#cg-toggle');
  for (const d of create ? pin + pin : pin) await page.click(`.pin-key:text-is("${d}")`);
  await page.waitForSelector('#cg-tools:not([hidden])');
}
async function seedV1(page) {
  const v1 = JSON.parse(fs.readFileSync(path.join(FIX, 'v1-profile.json'), 'utf8'));
  await page.goto(BASE + '/__blank');
  await page.evaluate(p => new Promise((res, rej) => {
    const r = indexedDB.open('bol', 1);
    r.onupgradeneeded = () => { r.result.createObjectStore('kv'); r.result.createObjectStore('media', { keyPath: 'id' }); };
    r.onsuccess = () => { const t = r.result.transaction('kv', 'readwrite'); t.objectStore('kv').put(p, 'profile'); t.oncomplete = () => { r.result.close(); res(); }; t.onerror = rej; };
    r.onerror = rej;
  }), v1);
}

console.log('Bol end-to-end tests');

// ------------------------------------------------------------- PHASE 1 ---
await test('first run asks for language; Core board is home with fixed core words', async ({ page }) => {
  await open(page);
  assert(await page.isVisible('.tab.active.home'), 'Core tab should be active');
  const labels = await gridLabels(page);
  assert(labels.length >= 30, 'expected ~30+ core words, got ' + labels.length);
  eq(labels.slice(0, 6), ['I', 'you', 'want', "don't want", 'yes', 'no'], 'first row of core words');
  for (const w of ['like', 'more', 'again', 'stop', 'go', 'come', 'help', 'look', 'give', 'open', 'eat', 'drink',
    'play', 'finished', 'this', 'that', 'here', 'there', 'in', 'on', 'up', 'down', 'good', 'bad', 'mine', 'what', 'where', 'please', 'thank you'])
    assert(labels.includes(w), 'missing core word ' + w);
});

await test('buttons are coloured by word type (verbs green, people yellow…) and can be switched', async ({ page }) => {
  await open(page);
  const col = l => page.$eval(`.sym[aria-label="${l}"]`, e => e.style.getPropertyValue('--cat'));
  eq(await col('want'), '#8fd18f', 'verb colour');
  eq(await col('I'), '#ffe066', 'pronoun colour');
  eq(await col('good'), '#8cc4ff', 'describing colour');
  eq(await col('please'), '#ff9ec7', 'social colour');
  await enterCaregiver(page);
  await page.click('#cg-settings');
  await page.selectOption('select:has(option[value=wordtype])', 'category');
  await page.click('.modal.full .modal-head .icon-btn');
  eq(await col('want'), '#2a6f97', 'category colour after switching');
});

await test('Phrases tab has ~30 whole sentences; Core stays one tap away', async ({ page }) => {
  await open(page);
  await page.click('.tab:has-text("Phrases")');
  const labels = await gridLabels(page);
  assert(labels.length >= 30, 'expected ~30 phrases, got ' + labels.length);
  await page.click('.sym[aria-label="I want water"]');
  assert((await page.textContent('#sentence')).includes('I want water'), 'phrase added to sentence');
  await page.click('.tab:has-text("Food")');
  assert((await gridLabels(page)).includes('idli'), 'topic board reachable in one tap');
  await page.click('.tab.home');
  eq((await gridLabels(page))[0], 'I', 'back to Core in one tap');
});

/** Record every audio clip the page plays (src, speed, whether it finished). */
async function spyAudio(page) {
  await page.addInitScript(() => {
    window.__plays = [];
    const orig = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () {
      const rec = { rate: this.playbackRate }; window.__plays.push(rec);
      this.addEventListener('ended', () => { rec.ended = true; });
      return orig.call(this);
    };
  });
  const clips = [];
  page.on('request', r => { const m = r.url().match(/api\/v1\/audio\/(.+?\.mp3)/); if (m) clips.push(m[1]); });
  return { clips, plays: () => page.evaluate(() => window.__plays) };
}
const waitPlays = (page, n) => page.waitForFunction(n => window.__plays.filter(p => p.ended).length >= n, n, { timeout: 20000 });

await test('no voice: built-in recordings speak each word and the sentence (no blocking card)', async ({ page }) => {
  const spy = await spyAudio(page);
  await open(page);
  await page.click('.sym[aria-label="want"]');
  await waitPlays(page, 1);
  await page.click('.sym[aria-label="drink"]');
  await waitPlays(page, 2);
  assert(spy.clips.includes('en/core-2.mp3') && spy.clips.includes('en/core-21.mp3'), 'clips fetched: ' + spy.clips.slice(0, 5));
  assert((await status(page)).includes('recordings'), 'says recordings are used: ' + await status(page));
  await page.click('#btn-speak');
  await waitPlays(page, 4);
  assert(!(await page.isVisible('#show-card')), 'voiced, so no card');
});

await test('no voice and no recording: visible warning on tap, full-screen words on Speak (never silent)', async ({ page }) => {
  await page.route('**/api/v1/audio/**', r => r.abort());
  await open(page);
  await page.click('.sym[aria-label="want"]');
  await page.click('.sym[aria-label="drink"]');
  await page.waitForSelector('#status.warn', { timeout: 15000 });
  assert(!(await page.isVisible('#show-card')), 'card must not block tapping');
  await page.click('#btn-speak');
  await page.waitForSelector('#show-card:not([hidden])', { timeout: 15000 });
  assert((await page.textContent('#show-card')).includes('drink'), 'card shows the words');
});

await test('a recording is only used if it says the button\'s current words', async ({ page }) => {
  await page.route('**/api/v1/audio/manifest.json', async r => {
    const m = await (await r.fetch()).json();
    m.files['en/core-2.mp3'].text = 'something else';      // as if the button was edited
    await r.fulfill({ json: m });
  });
  const spy = await spyAudio(page);
  await open(page);
  await page.click('.sym[aria-label="want"]');
  await page.waitForSelector('#status.warn', { timeout: 15000 });
  assert(!spy.clips.includes('en/core-2.mp3') || !(await spy.plays()).some(p => p.ended), 'mismatched clip not played');
  await page.click('.sym[aria-label="drink"]');
  await waitPlays(page, 1);                                   // matching clip still plays
});

await test('board names are said when a board is opened, and can be turned off', async ({ page }) => {
  const spy = await spyAudio(page);
  await open(page);
  await page.click('.tab:has-text("Food")');
  await waitPlays(page, 1);
  assert(spy.clips.includes('en/cat-food.mp3'), 'board name clip: ' + spy.clips.filter(c => c.includes('cat-')));
  await enterCaregiver(page);
  await page.click('#cg-settings');
  await page.click('label.check:has-text("Say the name of a board") input');
  await page.click('.modal.full .modal-head .icon-btn');
  await page.click('#cg-toggle');
  const before = (await spy.plays()).length;
  await page.click('.tab:has-text("Play")');
  await page.waitForTimeout(4000);
  eq((await spy.plays()).length, before, 'no board name when turned off');
});

await test('Very slow speed also slows the built-in recordings', async ({ page }) => {
  await spyAudio(page);
  await open(page);
  await enterCaregiver(page);
  await page.click('#cg-settings');
  await page.selectOption('select:has(option[value="0.5"])', '0.5');
  await page.click('.modal.full .modal-head .icon-btn');
  await page.click('#cg-toggle');
  await page.click('.sym[aria-label="want"]');
  await waitPlays(page, 1);
  const r = (await page.evaluate(() => window.__plays))[0].rate;
  assert(Math.abs(r - 0.5 / 0.9) < 0.01, 'playback rate ' + r);
});

await test('unfinished sentence survives a reload (force-close)', async ({ page }) => {
  await open(page);
  await page.click('.sym[aria-label="want"]');
  await page.click('.sym[aria-label="more"]');
  await page.reload();
  await page.waitForSelector('#grid .sym');
  const s = await page.textContent('#sentence');
  assert(s.includes('want') && s.includes('more'), 'draft restored: ' + s);
});

await test('long-press shows other ways to say it; ★ saves to My phrases', async ({ page }) => {
  await open(page);
  await page.click('.tab:has-text("Needs")');
  const box = await page.locator('.sym[aria-label="water"]').boundingBox();
  await page.mouse.move(box.x + 20, box.y + 20); await page.mouse.down(); await page.waitForTimeout(800); await page.mouse.up();
  await page.click('.modal .btn.big:has-text("thirsty")');
  await page.click('#btn-save');
  assert((await page.textContent('#phrases')).includes("I'm thirsty"), 'phrase saved');
});

await test('caregiver adds a photo button into the next empty slot; nothing moves', async ({ page }) => {
  await open(page);
  const before = await gridLabels(page);
  await enterCaregiver(page);
  await page.click('#cg-add');
  await page.setInputFiles('.editor input[type=file]:not([capture])', path.join(ROOT, 'icons', 'icon-512.png'));
  await page.waitForSelector('text=✓');
  await page.fill('.editor input[lang=en]', 'chai');
  await page.click('.modal-actions .btn.primary');
  assert(/chai.*\d+/.test(await status(page)), 'timing toast shown');
  const after = await gridLabels(page);
  eq(after.slice(0, before.length), before, 'existing buttons unchanged');
  eq(after[before.length], 'chai', 'new button in next slot');
});

await test('a broken image file shows an error and never freezes the editor', async ({ page }) => {
  await open(page);
  await enterCaregiver(page);
  await page.click('#cg-add');
  const bad = path.join(OUT, 'bad.png'); fs.writeFileSync(bad, 'not an image');
  await page.setInputFiles('.editor input[type=file]:not([capture])', bad);
  await page.waitForSelector('.editor .hint:has-text("⚠️")', { timeout: 20000 });
  await page.fill('.editor input[lang=en]', 'swing');
  await page.click('.modal-actions .btn.primary');
  assert((await status(page)).includes('swing'), 'saved without photo');
});

await test('export on one device, import on another (with summary), then works offline', async ({ page }) => {
  await open(page);
  await page.click('.sym[aria-label="want"]'); await page.click('#btn-save');
  await enterCaregiver(page);
  await page.click('#cg-settings');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('.btn:has-text("Download backup")')]);
  const file = path.join(OUT, 'backup.bol.json'); await dl.saveAs(file);
  const ctx2 = await browser.newContext();
  const p2 = await ctx2.newPage();
  await open(p2);
  await enterCaregiver(p2, '9999');
  await p2.click('#cg-settings');
  await p2.setInputFiles('.settings input[type=file]', file);
  await p2.click('.modal-actions .btn:has-text("Import")');
  await p2.waitForSelector('text=Import complete');
  assert((await p2.textContent('.modal-body')).includes('saved phrases'), 'summary shown');
  await p2.click('.modal-actions .btn:has-text("OK")');
  assert((await p2.textContent('#phrases')).includes('want'), 'phrase came across');
  await p2.evaluate(() => navigator.serviceWorker.ready);
  await p2.reload(); await p2.waitForSelector('#grid .sym');
  await ctx2.setOffline(true);
  await p2.reload(); await p2.waitForSelector('#grid .sym', { timeout: 8000 });
  await ctx2.close();
});

await test('one-tap "Restore last working version"', async ({ page }) => {
  await open(page);
  await enterCaregiver(page);
  await page.click('#cg-settings');
  await page.click('.settings .btn.danger:has-text("Reset")');
  await page.click('.modal-actions .btn.danger');
  await page.click('#cg-settings');
  await page.click('.settings .btn.primary:has-text("Restore last working version")');
  assert(/Restored/.test(await status(page)), 'restore reported');
});

await test('upgrade from Bol v1 keeps everything and snapshots first', async ({ page }) => {
  await seedV1(page);
  await page.goto(BASE + '/');
  await page.waitForSelector('#grid .sym');
  assert(!(await page.isVisible('.lang-btn')), 'v1 users are not asked for a language again');
  const st = await status(page);
  assert(/अपडेट|updated/.test(st), 'upgrade message: ' + st);
  const p = await page.evaluate(() => new Promise(res => {
    const r = indexedDB.open('bol', 1);
    r.onsuccess = () => {
      const t = r.result.transaction('kv'); const s = t.objectStore('kv');
      const a = s.get('profile'), b = s.get('snapshots');
      t.oncomplete = () => res({ profile: a.result, snaps: b.result });
    };
  }));
  eq(p.profile.schema, 2, 'schema');
  eq(p.profile.settings.lang, 'hi', 'language kept');
  eq(p.profile.settings.pin, '2468', 'PIN kept');
  eq(p.profile.settings.theme, 'calm', 'theme kept');
  const b = id => p.profile.buttons.find(x => x.id === id);
  eq(b('b-custom1').slot, 10, 'custom button kept its slot');
  eq(b('b-custom1').img, 'i-fake-photo', 'photo reference kept');
  eq(b('b-custom1').audio, 'a-fake-rec', 'recording reference kept');
  eq(b('needs-7').text.hi, 'जल', 'caregiver edit not overwritten');
  eq(b('needs-6').text.hi, 'टॉयलेट', 'untouched starter word refreshed');
  assert(b('food-10').slot !== 10, 'new starter word placed in an empty slot');
  assert(p.profile.categories[0].id === 'core', 'Core board added first');
  eq(p.profile.phrases[0].items[0].text.hi, 'जल', 'saved phrase converted');
  assert(p.snaps.some(s => s.reason === 'before-upgrade' && (s.profile.schema || 1) === 1), 'v1 snapshot taken before upgrade');
});

await test('"Update available – tap to reload" appears for a new version', async ({ page }) => {
  swSuffix = '';
  await open(page);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload(); await page.waitForSelector('#grid .sym');
  swSuffix = '\n// new release ' + Date.now();
  await page.evaluate(() => navigator.serviceWorker.getRegistration().then(r => r.update()));
  await page.waitForSelector('#status.update', { timeout: 15000 });
  await Promise.all([page.waitForEvent('load'), page.click('#status.update .btn.small:not(.icon-btn)')]);
  await page.waitForSelector('#grid .sym');
  swSuffix = '';
});

await test('Hindi: language picker switches labels, interface and lang attribute', async ({ page }) => {
  await open(page, 'hi');
  eq(await page.getAttribute('html', 'lang'), 'hi', 'html lang');
  assert((await gridLabels(page)).includes('चाहिए'), 'Hindi core word');
  assert((await page.textContent('#btn-speak')).includes('बोलो'), 'Hindi interface');
});

// ------------------------------------------------------------- PHASE 2 ---
await test('first-run picker lists every language in its own script', async ({ page }) => {
  await page.goto(BASE + '/');
  await page.waitForSelector('.lang-btn');
  const names = await page.$$eval('.lang-btn', els => els.map(e => e.childNodes[0].textContent.trim()));
  eq(names, ['English', 'हिंदी', 'தமிழ்', 'ಕನ್ನಡ'], 'language names');
  const intro = await page.textContent('.lang-intro');
  assert(intro.includes('மொழி') && intro.includes('ಭಾಷೆ') && intro.includes('भाषा'), 'prompt in every language');
});

for (const [lang, want, speak, phrase, script] of [
  ['ta', 'வேணும்', 'பேசு', 'எனக்கு தண்ணி வேணும்', 'நான்'],
  ['kn', 'ಬೇಕು', 'ಮಾತಾಡು', 'ನನಗೆ ನೀರು ಬೇಕು', 'ನಾನು'],
]) {
  await test(`${lang}: board, interface, phrases, lang attribute and bundled font`, async ({ page }) => {
    await open(page, lang);
    eq(await page.getAttribute('html', 'lang'), lang, 'html lang');
    const labels = await gridLabels(page);
    assert(labels.includes(want) && labels.includes(script), 'core words in ' + lang);
    assert((await page.textContent('#btn-speak')).includes(speak), 'interface in ' + lang);
    await page.click('.tab:nth-child(2)');
    assert((await gridLabels(page)).includes(phrase), 'whole-sentence phrase in ' + lang);
    // The bundled Noto font for this script must actually load (works offline).
    const loaded = await page.evaluate(async txt => { await document.fonts.load('16px BolNoto', txt); await document.fonts.ready;
      return [...document.fonts].filter(f => f.family.replace(/"/g, '') === 'BolNoto' && f.status === 'loaded').length; }, script);
    assert(loaded >= 1, 'BolNoto font loaded');
  });
}

await test('Tamil with no Tamil voice: Tamil recordings play (not English), message names Tamil', async ({ page }) => {
  const spy = await spyAudio(page);
  await open(page, 'ta');
  await page.click('.sym[aria-label="வேணும்"]');
  await waitPlays(page, 1);
  assert(spy.clips.includes('ta/core-2.mp3'), 'Tamil clip: ' + spy.clips.slice(0, 3));
  const s = await status(page);
  assert(s.includes('தமிழ்'), 'Tamil message: ' + s);
  assert(!s.includes('English') && !s.includes('ஆங்கில'), 'not English: ' + s);
  await page.click('#btn-speak');
  await waitPlays(page, 2);
  assert(!(await page.isVisible('#show-card')), 'voiced, so no card');
});

await test('Test voice shows per-language status and Android install steps', async ({ page }) => {
  await open(page);
  await page.click('.sym[aria-label="want"]');
  await page.waitForSelector('#status .btn.small:has-text("Test voice")', { timeout: 15000 });
  await page.click('#status .btn.small:has-text("Test voice")');
  await page.click('.modal .btn.primary:has-text("Test voice")');
  await page.waitForSelector('.modal .report ol', { timeout: 60000 });
  const rows = await page.$$eval('.modal .report ul li', els => els.map(e => e.textContent));
  eq(rows.length, 4, 'one row per language');
  for (const n of ['English', 'हिंदी', 'தமிழ்', 'ಕನ್ನಡ']) assert(rows.some(r => r.includes(n)), 'status for ' + n);
  assert((await page.textContent('.modal .report ol')).includes('Install voice data'), 'Android steps shown');
});

await test('optional smaller second-language label under each button', async ({ page }) => {
  await open(page, 'ta');
  await enterCaregiver(page);
  await page.click('#cg-settings');
  await page.selectOption('select:has(option[value=""]):has(option[value=en])', 'en');
  await page.click('.modal.full .modal-head .icon-btn');
  await page.click('#cg-toggle');
  const second = await page.$eval('.sym[aria-label="வேணும்"] .label2', e => [e.textContent, e.lang]);
  eq(second, ['want', 'en'], 'second label');
});

// ------------------------------------------------------------- PHASE 3 ---
const symbolLoaded = (page, label) => page.$eval(`.sym[aria-label="${label}"] img`, i => i.complete && i.naturalWidth > 0 && i.src).catch(() => false);

await test('ARASAAC symbols replace emoji, also offline; emoji stays as fallback', async ({ page, ctx }) => {
  await open(page);
  await page.waitForFunction(() => document.querySelector('.sym[aria-label="want"] img'));
  assert(String(await symbolLoaded(page, 'want')).includes('symbols/core-2.webp'), 'core symbol shown');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload(); await page.waitForSelector('#grid .sym');
  await ctx.setOffline(true);
  await page.reload(); await page.waitForSelector('#grid .sym');
  await page.waitForFunction(() => { const i = document.querySelector('.sym[aria-label="drink"] img'); return i && i.complete && i.naturalWidth > 0; }, null, { timeout: 8000 });
  await page.click('.tab:has-text("Food")');
  eq(await page.$eval('.sym[aria-label="roti"] .icon', e => e.textContent), '🫓', 'emoji kept where no good symbol');
  await ctx.setOffline(false);
});

await test('caregiver can switch symbols off (emoji) and sees ARASAAC credits', async ({ page }) => {
  await open(page);
  await enterCaregiver(page);
  await page.click('#cg-settings');
  assert((await page.textContent('#set-about')).includes('Sergio Palao') &&
         (await page.textContent('#set-about')).includes('CC BY-NC-SA 4.0'), 'ARASAAC attribution shown');
  await page.click('label.check:has-text("ARASAAC") input');
  await page.click('.modal.full .modal-head .icon-btn');
  await page.click('#cg-toggle');
  eq(await page.$$eval('.sym[aria-label="want"] img', a => a.length), 0, 'no symbol when switched off');
  eq(await page.$eval('.sym[aria-label="want"] .icon', e => e.textContent), '🤲', 'emoji shown');
});

// ------------------------------------------------------------- PHASE 4 ---
async function typeAndSpeak(page, text) {
  await page.fill('#type-box', text);
  await page.click('.type-panel .btn.speak');
  await page.waitForTimeout(200);
  if (await page.isVisible('#show-card')) await page.click('#show-card');
}
const suggestions = page => page.$$eval('.suggestion', els => els.map(e => e.textContent));

await test('Type tab: speak typed text; suggestions from own sentences ranked by match, frequency, recency', async ({ page }) => {
  await open(page);
  await page.click('.tab:has-text("Type")');
  await page.fill('#type-box', 'hello there');
  await page.click('.type-panel .btn.speak');
  await page.waitForSelector('#show-card:not([hidden])', { timeout: 15000 });   // no voice: shown, not silent
  assert((await page.textContent('#show-card')).includes('hello there'), 'typed text shown');
  await page.click('#show-card');
  await typeAndSpeak(page, 'I want milk');
  await typeAndSpeak(page, 'I want milk');
  await typeAndSpeak(page, 'I want water');
  await page.fill('#type-box', 'i w');
  const s1 = await suggestions(page);
  eq(s1.slice(0, 2), ['I want milk', 'I want water'], 'prefix matches, most used first');
  await page.fill('#type-box', 'wat');
  eq((await suggestions(page))[0], 'I want water', 'word-start match');
  await page.fill('#type-box', 'ilk');
  eq((await suggestions(page))[0], 'I want milk', 'substring match');
  await page.click('.suggestion');
  eq(await page.inputValue('#type-box'), 'I want milk', 'tap suggestion fills box');
});

await test('Type tab: saved phrases are suggested; typed text survives reload; caregiver can clear history', async ({ page }) => {
  await open(page);
  await page.click('.sym[aria-label="want"]'); await page.click('.sym[aria-label="drink"]');
  await page.click('#btn-save');
  await page.click('.tab:has-text("Type")');
  await page.fill('#type-box', 'dri');
  eq((await suggestions(page))[0], '★ want drink', 'saved phrase suggested');
  await typeAndSpeak(page, 'see you later');
  await page.fill('#type-box', 'half typed');
  await page.reload(); await page.waitForSelector('#grid .sym');
  await page.click('.tab:has-text("Type")');
  eq(await page.inputValue('#type-box'), 'half typed', 'typed draft restored');
  await enterCaregiver(page);
  await page.click('#cg-settings');
  await page.click('.btn:has-text("Clear typing history")');
  await page.click('.modal-actions .btn.danger');
  await page.click('.modal.full .modal-head .icon-btn');
  await page.click('#cg-toggle');
  await page.click('.tab:has-text("Type")');
  await page.fill('#type-box', 'see');
  eq(await suggestions(page), [], 'history cleared');
});

await test('Typed Tamil is never read by another language voice (shown instead)', async ({ page }) => {
  await open(page, 'ta');
  await page.click('.tab:nth-child(4)');
  await page.fill('#type-box', 'எனக்கு தண்ணி வேணும்');
  await page.click('.type-panel .btn.speak');
  await page.waitForSelector('#show-card:not([hidden])', { timeout: 15000 });
  assert((await page.textContent('#show-card')).includes('எனக்கு தண்ணி வேணும்'), 'Tamil text shown on screen');
  const st = await status(page);
  assert(!st.includes('English'), 'did not fall back to English voice: ' + st);
});

await test('Tile API matches the vocabulary and every symbol URL exists', async ({ page }) => {
  // api/ must be regenerated whenever data/vocab.json changes.
  execFileSync('python3', [path.join(ROOT, 'tools', 'build_api.py'), '--check'], { stdio: 'pipe' });
  const vocab = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'vocab.json'), 'utf8'));
  const SITE = 'https://thomasneoanderson.github.io/bol/';
  const get = async u => { const r = await page.request.get(BASE + '/' + u.replace(SITE, '')); assert(r.ok(), 'missing ' + u); return r.json(); };
  const index = await get(SITE + 'api/v1/index.json');
  const tiles = await get(index.endpoints.tiles);
  eq(tiles.length, vocab.buttons.length, 'one tile per starter button');
  const core = await get(index.endpoints.category.replace('{id}', 'core'));
  const coreWords = vocab.buttons.filter(b => b.cat === 'core').sort((a, b) => a.slot - b.slot).map(b => b.text.en);
  eq(core.tiles.map(t => t.label.en), coreWords, 'core tiles in slot order');
  const one = await get(index.endpoints.tile.replace('{id}', 'needs-2'));
  eq(one.label.en, 'help', 'single tile endpoint');
  for (const t of tiles.filter(t => t.symbol)) {
    const r = await page.request.get(BASE + '/' + t.symbol.url.replace(SITE, ''));
    assert(r.ok(), 'symbol missing for ' + t.id);
  }
});

await test('Tile audio: one clip per tile, alternative and language, all present and up to date', async ({ page }) => {
  execFileSync('python3', [path.join(ROOT, 'tools', 'build_audio.py'), '--check'], { stdio: 'pipe' });
  const SITE = 'https://thomasneoanderson.github.io/bol/';
  const tiles = JSON.parse(fs.readFileSync(path.join(ROOT, 'api', 'v1', 'tiles.json'), 'utf8'));
  let n = 0;
  for (const t of tiles) for (const a of [t.audio, ...t.alternativeAudio]) for (const url of Object.values(a)) {
    const f = path.join(ROOT, url.replace(SITE, ''));
    assert(fs.existsSync(f) && fs.statSync(f).size > 2000, 'missing or empty audio ' + url);
    n++;
  }
  eq(n, 4 * (tiles.length + tiles.reduce((s, t) => s + t.alternatives.length, 0)), 'clip count');
  const r = await page.request.get(BASE + '/api/v1/audio/ta/core-0.mp3');
  assert(r.ok() && (await r.body()).length > 2000, 'clip served');
});

await test('API (bol.js) builds the same sentence and suggestions as the app (Hindi)', async ({ page }) => {
  await open(page, 'hi');
  for (const w of ['मैं', 'चाहिए', 'और']) await page.click(`#grid .sym[aria-label="${w}"]`);
  const appText = (await page.$$eval('#sentence .chip span[lang]', els => els.map(e => e.textContent.trim()))).join(' ');
  const ids = await page.evaluate(() => JSON.parse(localStorage.getItem('bol-draft')).map(it => it.bid));
  await page.click('.tab:has-text("लिखें")');
  await typeAndSpeak(page, 'मुझे पानी चाहिए');
  await typeAndSpeak(page, 'मुझे पानी चाहिए');
  await typeAndSpeak(page, 'मुझे खाना चाहिए');
  await typeAndSpeak(page, 'पानी दो');
  for (const q of ['मुझे', 'पा', 'ना']) {
    await page.fill('#type-box', q);
    const appSugg = await suggestions(page);
    const profile = await page.evaluate(() => new Promise(res => {
      const r = indexedDB.open('bol'); r.onsuccess = () => { const g = r.result.transaction('kv').objectStore('kv').get('profile'); g.onsuccess = () => res(g.result); };
    }));
    const apiSugg = await page.evaluate(async ({ q, history, phrases }) => {
      const bol = await import('/api/v1/bol.js');
      const saved = phrases.map(p => p.items.map(it => ({ text: it.text })));
      return (await bol.autocomplete(q, 'hi', { history, saved, starterPhrases: false })).sentences.map(s => (s.source === 'history' ? '' : '★ ') + s.text);
    }, { q, history: profile.history, phrases: profile.phrases });
    assert(appSugg.length >= 1, `app shows suggestions for "${q}"`);
    eq(apiSugg, appSugg, `suggestions for "${q}"`);
  }
  const api = await page.evaluate(async ids => (await import('/api/v1/bol.js')).buildSentence(ids, 'hi'), ids);
  eq(api.text, appText, 'sentence text');
  eq(api.words.map(w => w.id), ids, 'tile ids');
});

await test('bol.js: phrase match, typed words, errors and speech plan', async ({ page }) => {
  await page.goto(BASE + '/__blank');
  const r = await page.evaluate(async () => {
    const bol = await import('/api/v1/bol.js');
    const out = {};
    const s = await bol.buildSentence(['core-0', 'core-2', 'needs-7'], 'hi');
    out.text = s.text; out.phrase = s.phrase && s.phrase.text; out.plan = s.speech;
    out.typed = (await bol.buildSentence([{ text: 'ரவி' }, 'core-2'], 'ta')).speech;
    out.alt = (await bol.buildSentence(['needs-2.alt0'], 'en')).text;
    for (const bad of [['nope'], ['needs-2.alt9']]) { try { await bol.buildSentence(bad, 'en'); } catch (e) { (out.errors ||= []).push(e.message); } }
    try { await bol.buildSentence(['core-0'], 'fr'); } catch (e) { out.lang = e.message; }
    out.search = (await bol.searchTiles({ query: 'पानी', limit: 3 })).map(t => t.id);
    out.complete = (await bol.autocomplete('I want wat', 'en')).tiles.map(t => t.label).slice(0, 2);
    return out;
  });
  eq(r.text, 'मैं चाहिए पानी', 'word-by-word like the app');
  eq(r.phrase, 'मुझे पानी चाहिए', 'ready-made sentence with natural order');
  eq(r.plan[0].voices, ['hi-IN', 'hi'], 'Hindi voices');
  eq(r.plan[0].fallback && r.plan[0].fallback.text, 'I want water', 'English fallback');
  eq(r.typed[0].fallback, null, 'typed Tamil never gets another language voice');
  eq(r.alt, 'help me please', 'alternative wording');
  assert(r.errors.length === 2 && r.errors.every(e => /Unknown tile/.test(e)), 'unknown tiles rejected: ' + r.errors);
  assert(/Unknown language/.test(r.lang), 'unknown language rejected');
  assert(r.search.includes('needs-7'), 'search in Hindi finds water');
  assert(r.complete[0] === 'water', 'first completion of "wat" is water: ' + r.complete);
});

// ---------------------------------------------------------------- summary ---
await browser.close();
server.close();
const failed = results.filter(r => !r[0]);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
