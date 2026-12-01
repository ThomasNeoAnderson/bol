#!/usr/bin/env node
// server.mjs — Bol local backend.
//
//   npm start                 # this computer only: http://localhost:8787
//   BOL_PIN=1234 npm start -- --lan   # also reachable from a phone/headset on the same Wi-Fi
//
// A caregiver writes yes/no questions (anything else is refused, with a
// reason); the avatar game fetches them, plays them as speech made on this
// computer, shows Yes / No, and posts the child's answer back.
// See README.md for the API. Nothing leaves this computer.
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkYesNo, REASONS, LANGS } from './lib/yesno.mjs';
import { createTTS, RUNTIME } from './lib/tts.mjs';
import { createStore } from './lib/store.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');                     // the Bol app (vocabulary, symbols)
export const VERSION = '0.1.0';

const readJSON = f => JSON.parse(fs.readFileSync(f, 'utf8'));
function bolData() {
  const vocab = readJSON(path.join(ROOT, 'data', 'vocab.json'));
  const langs = readJSON(path.join(ROOT, 'data', 'languages.json'));
  const btn = id => vocab.buttons.find(b => b.id === id);
  return {
    languages: langs.filter(l => LANGS.includes(l.code)).map(l => ({ code: l.code, name: l.name, englishName: l.englishName })),
    options: { yes: btn('core-4'), no: btn('core-5') },     // Bol's own yes / no buttons and pictures
  };
}

export function createServer({ dataFile = path.join(HERE, 'data', 'store.json'), modelDir = path.join(HERE, 'models'),
  cacheDir, pin = process.env.BOL_PIN || null, tts } = {}) {
  const store = createStore(dataFile);
  tts = tts || createTTS({ modelDir, cacheDir });
  const bol = bolData();

  const send = (res, code, body, type = 'application/json; charset=utf-8') => {
    res.writeHead(code, { 'Content-Type': type, 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' });
    res.end(type.startsWith('application/json') ? JSON.stringify(body) : body);
  };
  const fail = (res, code, reason, extra = {}) => send(res, code, { error: reason, message: REASONS[reason] || extra.message || reason, ...extra });
  const body = req => new Promise((resolve, reject) => {
    let s = ''; req.setEncoding('utf8');
    req.on('data', c => { s += c; if (s.length > 1e5) { reject(Object.assign(new Error('too big'), { status: 413 })); req.destroy(); } });
    req.on('end', () => { try { resolve(s ? JSON.parse(s) : {}); } catch (e) { reject(Object.assign(new Error('bad JSON'), { status: 400 })); } });
  });
  const pinOK = req => !pin || req.headers['x-bol-pin'] === pin;
  const speedOf = u => Math.max(0.5, Math.min(2, Number(u.searchParams.get('speed')) || 1));

  async function audio(res, text, lang, speed) {
    try {
      const r = await tts.synth(text, lang, { speed });
      res.writeHead(200, { 'Content-Type': 'audio/wav', 'Access-Control-Allow-Origin': '*', 'X-Bol-Engine': r.engine,
        'Access-Control-Expose-Headers': 'X-Bol-Engine', 'Cache-Control': 'no-store' });
      res.end(r.wav);
    } catch (e) {
      fail(res, e.code === 'no-voice' ? 503 : e.code === 'empty' ? 422 : 500, e.code || 'tts-failed', { message: e.message });
    }
  }
  const optionsFor = lang => Object.fromEntries(['yes', 'no'].map(k => {
    const b = bol.options[k];
    return [k, { text: b.text[lang] || b.text.en, symbol: '/' + b.sym, audio: `/api/options/${k}/audio?lang=${lang}` }];
  }));

  async function handle(req, res) {
    const u = new URL(req.url, 'http://x');
    const p = u.pathname, m = req.method;
    if (m === 'OPTIONS') {
      res.writeHead(204, { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET,POST,PUT,DELETE,OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, X-Bol-Pin' });
      return res.end();
    }
    // Caregiver page and Bol's pictures
    if (m === 'GET' && (p === '/' || p === '/index.html')) return send(res, 200, fs.readFileSync(path.join(HERE, 'public', 'index.html')), 'text/html; charset=utf-8');
    if (m === 'GET' && /^\/symbols\/[\w.-]+\.webp$/.test(p)) {
      const f = path.join(ROOT, p);
      return fs.existsSync(f) ? send(res, 200, fs.readFileSync(f), 'image/webp') : fail(res, 404, 'not-found');
    }

    if (m === 'GET' && p === '/api/health')
      return send(res, 200, { ok: true, version: VERSION, runtime: RUNTIME, voices: tts.status(), questions: store.questions().length, pinRequired: !!pin });
    if (m === 'GET' && p === '/api/languages') return send(res, 200, bol.languages);

    // Yes / No for the game: words, pictures and speech in each language
    if (m === 'GET' && p === '/api/options') {
      const lang = u.searchParams.get('lang') || 'en';
      if (!LANGS.includes(lang)) return fail(res, 400, 'unknown-language');
      return send(res, 200, optionsFor(lang));
    }
    let mt = p.match(/^\/api\/options\/(yes|no)\/audio$/);
    if (m === 'GET' && mt) {
      const lang = u.searchParams.get('lang') || 'en';
      if (!LANGS.includes(lang)) return fail(res, 400, 'unknown-language');
      return audio(res, optionsFor(lang)[mt[1]].text, lang, speedOf(u));
    }

    if (m === 'POST' && p === '/api/check') {
      const b = await body(req);
      const r = checkYesNo(b.text, b.lang);
      return send(res, 200, r.ok ? r : { ...r, message: REASONS[r.reason] });
    }

    if (m === 'GET' && p === '/api/questions') {
      const lang = u.searchParams.get('lang');
      return send(res, 200, store.questions(lang).map(q => ({ ...q, audio: `/api/questions/${q.id}/audio` })));
    }
    if (m === 'POST' && p === '/api/questions') {
      if (!pinOK(req)) return fail(res, 401, 'pin', { message: 'Wrong or missing caregiver PIN (header X-Bol-Pin).' });
      const b = await body(req);
      const r = checkYesNo(b.text, b.lang);
      if (!r.ok) return fail(res, 422, r.reason, { detail: r.detail });
      const q = store.addQuestion(r.text, b.lang);
      tts.synth(q.text, q.lang).catch(() => {});               // make the speech now, so the game never waits
      return send(res, 201, { ...q, audio: `/api/questions/${q.id}/audio` });
    }
    mt = p.match(/^\/api\/questions\/([\w]+)(\/audio|\/move)?$/);
    if (mt) {
      const q = store.question(mt[1]);
      if (!q) return fail(res, 404, 'not-found', { message: 'No such question.' });
      if (m === 'GET' && mt[2] === '/audio') return audio(res, q.text, q.lang, speedOf(u));
      if (m === 'GET' && !mt[2]) return send(res, 200, { ...q, audio: `/api/questions/${q.id}/audio` });
      if (!pinOK(req)) return fail(res, 401, 'pin', { message: 'Wrong or missing caregiver PIN (header X-Bol-Pin).' });
      if (m === 'PUT' && !mt[2]) {
        const b = await body(req);
        const lang = b.lang || q.lang;
        const r = checkYesNo(b.text ?? q.text, lang);
        if (!r.ok) return fail(res, 422, r.reason, { detail: r.detail });
        return send(res, 200, store.updateQuestion(q.id, { text: r.text, lang }));
      }
      if (m === 'POST' && mt[2] === '/move') {
        const b = await body(req);
        store.moveQuestion(q.id, Number(b.to) || 0);
        return send(res, 200, store.questions().map(x => x.id));
      }
      if (m === 'DELETE' && !mt[2]) { store.deleteQuestion(q.id); return send(res, 200, { deleted: q.id }); }
    }

    if (m === 'POST' && p === '/api/answers') {
      const b = await body(req);
      const q = store.question(b.questionId);
      if (!q) return fail(res, 404, 'not-found', { message: 'No such question.' });
      if (!['yes', 'no'].includes(b.answer)) return fail(res, 422, 'bad-answer', { message: 'answer must be "yes" or "no".' });
      const extra = {};
      if (typeof b.child === 'string') extra.child = b.child.slice(0, 50);
      if (Number.isFinite(b.ms)) extra.ms = Math.round(b.ms);     // time the child took to answer
      return send(res, 201, store.addAnswer(q, b.answer, extra));
    }
    if (m === 'GET' && p === '/api/answers') return send(res, 200, store.answers(Number(u.searchParams.get('limit')) || 100));
    if (m === 'DELETE' && p === '/api/answers') {
      if (!pinOK(req)) return fail(res, 401, 'pin', { message: 'Wrong or missing caregiver PIN (header X-Bol-Pin).' });
      store.clearAnswers(); return send(res, 200, { cleared: true });
    }

    if (m === 'POST' && p === '/api/speak') {
      const b = await body(req);
      if (!LANGS.includes(b.lang)) return fail(res, 400, 'unknown-language');
      if (!b.text || String(b.text).length > 300) return fail(res, 422, 'empty', { message: 'text must be 1–300 characters.' });
      return audio(res, String(b.text), b.lang, Math.max(0.5, Math.min(2, Number(b.speed) || 1)));
    }
    return fail(res, 404, 'not-found', { message: `No route ${m} ${p}` });
  }

  const server = http.createServer((req, res) => handle(req, res).catch(e => {
    if (!res.headersSent) fail(res, e.status || 500, e.status ? 'bad-request' : 'server-error', { message: e.message });
  }));
  return { server, store, tts };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const lan = process.argv.includes('--lan');
  if (lan && !process.env.BOL_PIN) {
    console.error('With --lan, anyone on the Wi-Fi could change the questions. Set a caregiver PIN first, e.g.\n' +
      '  Windows PowerShell:  $env:BOL_PIN="1234"; npm start -- --lan\n  macOS/Linux:         BOL_PIN=1234 npm start -- --lan');
    process.exit(1);
  }
  const port = Number(process.env.PORT) || 8787;
  const { server, tts } = createServer();
  server.listen(port, lan ? '0.0.0.0' : '127.0.0.1', () => {
    console.log(`Bol backend ${VERSION}: http://localhost:${port}  (caregiver page)`);
    if (lan) for (const nets of Object.values(os.networkInterfaces())) for (const n of nets || [])
      if (n.family === 'IPv4' && !n.internal) console.log(`  on this Wi-Fi: http://${n.address}:${port}`);
    console.log('Voices:', Object.entries(tts.status()).map(([l, s]) => `${l}=${s}`).join(', '), `(runtime: ${RUNTIME})`);
    if (Object.values(tts.status()).includes('no-voice')) console.log('Missing voices: run  npm run models');
    const t0 = Date.now();
    tts.warm().then(() => console.log(`Voices loaded in ${((Date.now() - t0) / 1000).toFixed(1)} s. Ready.`));
  });
}
