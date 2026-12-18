// Caregiver voices made by Mimvox. A small fake Mimvox server stands in for the real
// one (which needs about 13 GB of models), implementing the parts of its documented
// HTTP API that Bol uses: GET /health, GET /v1/audio/voices, POST /v1/audio/speech.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { createServer } from '../server.mjs';
import { createCloner } from '../lib/clone.mjs';
import { toPcm16Mono, parseWav } from '../lib/wavutil.mjs';

const FIX = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures');
process.env.BOL_ESPEAK = 'off';
const PIN = { 'X-Bol-Pin': '1234' };

/** 32-bit float stereo WAV, as a cloning engine might send. */
function floatStereoWav(seconds = 0.25, rate = 24000) {
  const n = Math.round(seconds * rate), buf = Buffer.alloc(44 + n * 8);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + n * 8, 4); buf.write('WAVE', 8);
  buf.write('fmt ', 12); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(3, 20); buf.writeUInt16LE(2, 22);
  buf.writeUInt32LE(rate, 24); buf.writeUInt32LE(rate * 8, 28); buf.writeUInt16LE(8, 32); buf.writeUInt16LE(32, 34);
  buf.write('data', 36); buf.writeUInt32LE(n * 8, 40);
  for (let i = 0; i < n; i++) { buf.writeFloatLE(0.5, 44 + i * 8); buf.writeFloatLE(-0.1, 48 + i * 8); }
  return buf;
}

async function fakeMimvox() {
  const calls = [];
  const srv = http.createServer((req, res) => {
    let s = ''; req.on('data', c => s += c); req.on('end', () => {
      calls.push({ method: req.method, path: req.url, auth: req.headers.authorization || null, body: s ? JSON.parse(s) : null });
      if (req.url === '/health') { res.writeHead(200, { 'Content-Type': 'application/json' }); return res.end('{"status":"ok"}'); }
      if (req.url === '/v1/audio/voices') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ voices: [{ id: 'v-amma', name: 'Amma', language: 'hi', created: '2026-12-18T00:00:00Z', trained: true },
          { id: '../evil', name: 'bad id' }] }));
      }
      if (req.url === '/v1/audio/speech' && req.method === 'POST') {
        const b = JSON.parse(s);
        if (b.voice !== 'v-amma') { res.writeHead(404, { 'Content-Type': 'application/json' }); return res.end('{"error":{"message":"no voice","type":"not_found","code":"not_found"}}'); }
        res.writeHead(200, { 'Content-Type': 'audio/wav' }); return res.end(floatStereoWav());
      }
      res.writeHead(404); res.end();
    });
  });
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  return { srv, calls, url: `http://127.0.0.1:${srv.address().port}` };
}

async function start(mimvoxUrl) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'bol-clone-'));
  const models = path.join(tmp, 'models'); fs.mkdirSync(models);
  fs.copyFileSync(path.join(FIX, 'fake.onnx'), path.join(models, 'eng.onnx'));
  fs.copyFileSync(path.join(FIX, 'eng.json'), path.join(models, 'eng.json'));
  const cloner = createCloner({ url: mimvoxUrl, token: 'tok123', cacheDir: path.join(tmp, 'voice-cache') });
  const { server } = createServer({ dataFile: path.join(tmp, 'store.json'), modelDir: models, cacheDir: path.join(tmp, 'cache'),
    pin: '1234', cloner, log: () => {} });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (method, p, body, headers = {}) => {
    const res = await fetch(base + p, { method, headers: { 'Content-Type': 'application/json', ...headers }, body: body && JSON.stringify(body) });
    const type = res.headers.get('content-type') || '';
    return { status: res.status, engine: res.headers.get('x-bol-engine'), voice: res.headers.get('x-bol-voice'),
      body: type.includes('json') ? await res.json() : Buffer.from(await res.arrayBuffer()) };
  };
  return { server, call, tmp };
}
const until = async (fn, ms = 3000) => { const t0 = Date.now(); for (;;) { const r = await fn(); if (r) return r; if (Date.now() - t0 > ms) return null; await new Promise(r => setTimeout(r, 30)); } };

test('WAV from a cloning engine becomes 16-bit mono at the same rate', () => {
  const w = toPcm16Mono(floatStereoWav(0.1, 24000));
  const p = parseWav(w);
  assert.deepEqual([p.format, p.bits, p.channels, p.rate], [1, 16, 1, 24000]);
  assert.equal(p.data.length, 2400 * 2);
  assert.equal(p.data.readInt16LE(0), Math.round(0.2 * 32767));      // (0.5 + -0.1) / 2
  assert.equal(toPcm16Mono(w), w);                                     // already right: unchanged
  assert.throws(() => toPcm16Mono(Buffer.from('not audio at all')), /not a WAV/);
});

test('voices: Bol plus Mimvox voices; bad ids are dropped; health reports Mimvox', async t => {
  const m = await fakeMimvox(); const { server, call } = await start(m.url);
  t.after(() => { server.close(); m.srv.close(); });
  const v = await call('GET', '/api/voices');
  assert.equal(v.body.mimvox.available, true);
  assert.deepEqual(v.body.voices.map(x => [x.id, x.kind, x.consent]), [['bol', 'bol', true], ['v-amma', 'clone', false]]);
  assert.equal(m.calls.find(c => c.path === '/v1/audio/voices').auth, 'Bearer tok123');
  assert.equal((await call('GET', '/api/health')).body.cloning.available, true);
});

test('a cloned voice needs the owner\'s recorded permission first', async t => {
  const m = await fakeMimvox(); const { server, call } = await start(m.url);
  t.after(() => { server.close(); m.srv.close(); });
  const q = { text: 'क्या तुम्हें पानी चाहिए?', lang: 'hi', voice: 'v-amma' };
  const no = await call('POST', '/api/questions', q, PIN);
  assert.equal(no.status, 422); assert.equal(no.body.error, 'no-consent');
  assert.equal((await call('POST', '/api/voices/v-amma/consent', { confirm: true, by: 'Amma' })).status, 401);          // PIN
  assert.equal((await call('POST', '/api/voices/v-amma/consent', { by: 'Amma' }, PIN)).status, 422);                    // not confirmed
  assert.equal((await call('POST', '/api/voices/v-amma/consent', { confirm: true }, PIN)).status, 422);                 // who agreed?
  const ok = await call('POST', '/api/voices/v-amma/consent', { confirm: true, by: 'Amma (written form, 18 Dec)' }, PIN);
  assert.equal(ok.status, 201); assert.equal(ok.body.name, 'Amma');
  assert.equal((await call('POST', '/api/voices/..%2Fevil/consent', { confirm: true, by: 'x' }, PIN)).status, 400);
  const added = await call('POST', '/api/questions', q, PIN);
  assert.equal(added.status, 201); assert.equal(added.body.voice, 'v-amma');
});

test('speech in the caregiver\'s voice: made in the background, then served as 16-bit mono WAV', async t => {
  const m = await fakeMimvox(); const { server, call } = await start(m.url);
  t.after(() => { server.close(); m.srv.close(); });
  await call('POST', '/api/voices/v-amma/consent', { confirm: true, by: 'Amma' }, PIN);
  const q = (await call('POST', '/api/questions', { text: 'Do you want water?', lang: 'en', voice: 'v-amma' }, PIN)).body;
  const got = await until(async () => { const r = await call('GET', `/api/questions/${q.id}/audio`); return r.status === 200 ? r : null; });
  assert.ok(got, 'speech became ready');
  assert.equal(got.engine, 'mimvox'); assert.equal(got.voice, 'v-amma');
  const p = parseWav(got.body); assert.deepEqual([p.format, p.bits, p.channels, p.rate], [1, 16, 1, 24000]);
  const req = m.calls.find(c => c.path === '/v1/audio/speech');
  assert.deepEqual({ ...req.body }, { model: 'mimvox', input: 'Do you want water?', voice: 'v-amma', language: 'en', response_format: 'wav', speed: 1 });
  assert.equal(req.auth, 'Bearer tok123');
  assert.equal((await call('GET', '/api/questions')).body[0].voiceReady, true);
  // Bol's own voice is still there for the same question
  const bol = await call('GET', `/api/questions/${q.id}/audio?voice=bol`);
  assert.equal(bol.status, 200); assert.equal(bol.engine, 'mms');
  // Very slow is sent as Mimvox's slowest speed (0.8); the first request is not ready yet
  const slow = await call('GET', `/api/questions/${q.id}/audio?speed=0.5`);
  assert.equal(slow.status, 503); assert.equal(slow.body.error, 'voice-not-ready');
  await until(() => m.calls.some(c => c.body && c.body.speed === 0.8));
  assert.ok(m.calls.some(c => c.body && c.body.speed === 0.8));
});

test('when Mimvox is not running the game is told at once, and consented voices are still listed', async t => {
  const m = await fakeMimvox(); const url = m.url; await new Promise(r => m.srv.close(r));     // nothing listens there now
  const { server, call } = await start(url); t.after(() => server.close());
  const v = await call('GET', '/api/voices');
  assert.equal(v.body.mimvox.available, false); assert.match(v.body.mimvox.error, /not running/);
  await call('POST', '/api/voices/v-amma/consent', { confirm: true, by: 'Amma', name: 'Amma' }, PIN);
  assert.deepEqual((await call('GET', '/api/voices')).body.voices.map(x => x.id), ['bol', 'v-amma']);
  const q = (await call('POST', '/api/questions', { text: 'Are you tired?', lang: 'en', voice: 'v-amma' }, PIN)).body;
  const t0 = Date.now();
  const r = await call('GET', `/api/questions/${q.id}/audio`);
  assert.equal(r.status, 503); assert.equal(r.body.error, 'voice-not-ready'); assert.ok(Date.now() - t0 < 1500, 'answers quickly');
  assert.equal((await call('GET', `/api/questions/${q.id}/audio?voice=bol`)).status, 200);
  const heard = await call('POST', '/api/speak', { text: 'Are you tired?', lang: 'en', voice: 'v-amma' });
  assert.equal(heard.status, 503); assert.equal(heard.body.error, 'clone-unavailable');
});

test('answers record which voice the child heard', async t => {
  const m = await fakeMimvox(); const { server, call } = await start(m.url);
  t.after(() => { server.close(); m.srv.close(); });
  const q = (await call('POST', '/api/questions', { text: 'Are you hungry?', lang: 'en' }, PIN)).body;
  assert.equal(q.voice, 'bol');
  await call('POST', '/api/answers', { questionId: q.id, answer: 'yes', ms: 900, voice: 'v-amma' });
  await call('POST', '/api/answers', { questionId: q.id, answer: 'no', ms: 1200, voice: 'bol' });
  await call('POST', '/api/answers', { questionId: q.id, answer: 'no', voice: '../x' });
  assert.deepEqual((await call('GET', '/api/answers')).body.map(a => a.voice), [undefined, 'bol', 'v-amma']);
});

test('prepare all questions in a voice; withdrawing permission deletes its speech and resets questions', async t => {
  const m = await fakeMimvox(); const { server, call, tmp } = await start(m.url);
  t.after(() => { server.close(); m.srv.close(); });
  const a = (await call('POST', '/api/questions', { text: 'Are you hungry?', lang: 'en' }, PIN)).body;
  const b = (await call('POST', '/api/questions', { text: 'Is it hot?', lang: 'en' }, PIN)).body;
  assert.equal((await call('POST', '/api/voices/v-amma/prepare', {}, PIN)).status, 403);
  await call('POST', '/api/voices/v-amma/consent', { confirm: true, by: 'Amma' }, PIN);
  const prep = await call('POST', '/api/voices/v-amma/prepare', {}, PIN);
  assert.equal(prep.status, 202); assert.equal(prep.body.questions, 2);
  const ready = await until(async () => (await call('GET', '/api/questions?voice=v-amma')).body.every(q => q.voiceReady));
  assert.ok(ready, 'both ready in the voice');
  assert.equal((await call('GET', `/api/questions/${a.id}/audio?voice=v-amma`)).status, 200);
  await call('PUT', `/api/questions/${b.id}`, { voice: 'v-amma' }, PIN);
  assert.equal(fs.readdirSync(path.join(tmp, 'voice-cache', 'v-amma')).length, 2);
  const w = await call('DELETE', '/api/voices/v-amma/consent', null, PIN);
  assert.deepEqual(w.body, { withdrawn: 'v-amma', questionsReset: 1, clipsDeleted: 2 });
  assert.equal(fs.existsSync(path.join(tmp, 'voice-cache', 'v-amma')), false);
  assert.equal((await call('GET', `/api/questions/${b.id}`)).body.voice, 'bol');
  assert.equal((await call('GET', `/api/questions/${a.id}/audio?voice=v-amma`)).status, 403);
});
