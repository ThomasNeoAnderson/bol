import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from '../server.mjs';

const FIX = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures');
process.env.BOL_ESPEAK = 'off';

async function start(pin = '1234') {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'bol-srv-'));
  const models = path.join(tmp, 'models'); fs.mkdirSync(models);
  for (const l of ['eng', 'tam']) {
    fs.copyFileSync(path.join(FIX, 'fake.onnx'), path.join(models, l + '.onnx'));
    fs.copyFileSync(path.join(FIX, l + '.json'), path.join(models, l + '.json'));
  }
  const { server } = createServer({ dataFile: path.join(tmp, 'store.json'), modelDir: models, cacheDir: path.join(tmp, 'cache'), pin });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (method, p, body, headers = {}) => {
    const res = await fetch(base + p, { method, headers: { 'Content-Type': 'application/json', ...headers }, body: body && JSON.stringify(body) });
    const type = res.headers.get('content-type') || '';
    return { status: res.status, type, engine: res.headers.get('x-bol-engine'), cors: res.headers.get('access-control-allow-origin'),
      body: type.includes('json') ? await res.json() : Buffer.from(await res.arrayBuffer()) };
  };
  return { server, call, tmp };
}
const PIN = { 'X-Bol-Pin': '1234' };

test('health, languages, caregiver page', async t => {
  const { server, call } = await start(); t.after(() => server.close());
  const h = await call('GET', '/api/health');
  assert.equal(h.status, 200); assert.equal(h.cors, '*');
  assert.deepEqual(h.body.voices, { en: 'mms', hi: 'no-voice', ta: 'mms', kn: 'no-voice' });
  assert.equal(h.body.pinRequired, true);
  const l = await call('GET', '/api/languages');
  assert.deepEqual(l.body.map(x => x.code), ['en', 'hi', 'ta', 'kn']);
  const page = await call('GET', '/');
  assert.equal(page.status, 200); assert.ok(page.type.startsWith('text/html'));
});

test('only yes/no questions are accepted, and only with the PIN', async t => {
  const { server, call } = await start(); t.after(() => server.close());
  assert.equal((await call('POST', '/api/questions', { text: 'Do you want water?', lang: 'en' })).status, 401);
  const bad = await call('POST', '/api/questions', { text: 'What do you want?', lang: 'en' }, PIN);
  assert.equal(bad.status, 422); assert.equal(bad.body.error, 'question-word'); assert.ok(bad.body.message.includes('yes or no'));
  const choice = await call('POST', '/api/questions', { text: 'Tea or milk?', lang: 'en' }, PIN);
  assert.equal(choice.body.error, 'choice');
  const ok = await call('POST', '/api/questions', { text: 'do you want water', lang: 'en' }, PIN);
  assert.equal(ok.status, 201); assert.equal(ok.body.text, 'do you want water?');
  const ta = await call('POST', '/api/questions', { text: 'உனக்கு தண்ணி வேணுமா?', lang: 'ta' }, PIN);
  assert.equal(ta.status, 201);
  const list = await call('GET', '/api/questions');
  assert.deepEqual(list.body.map(q => q.lang), ['en', 'ta']);
  assert.deepEqual((await call('GET', '/api/questions?lang=ta')).body.map(q => q.text), ['உனக்கு தண்ணி வேணுமா?']);
  const chk = await call('POST', '/api/check', { text: 'Where is mummy?', lang: 'en' });
  assert.equal(chk.body.ok, false); assert.equal(chk.body.reason, 'question-word');
});

test('question audio is a WAV made locally; speed changes length; missing voice is a clear 503', async t => {
  const { server, call } = await start(); t.after(() => server.close());
  const q = (await call('POST', '/api/questions', { text: 'Are you hungry?', lang: 'en' }, PIN)).body;
  const a = await call('GET', q.audio);
  assert.equal(a.status, 200); assert.equal(a.type, 'audio/wav'); assert.equal(a.engine, 'mms');
  assert.equal(a.body.toString('ascii', 8, 12), 'WAVE');
  const slow = await call('GET', q.audio + '?speed=0.5');
  assert.ok(slow.body.length > a.body.length * 1.9);
  const hi = await call('POST', '/api/speak', { text: 'क्या तुम्हें पानी चाहिए?', lang: 'hi' });
  assert.equal(hi.status, 503); assert.equal(hi.body.error, 'no-voice');
});

test('yes / no options use Bol\'s words and pictures in each language', async t => {
  const { server, call } = await start(); t.after(() => server.close());
  const o = await call('GET', '/api/options?lang=ta');
  assert.equal(o.body.yes.text, 'ஆமா'); assert.equal(o.body.no.text, 'இல்ல');
  const pic = await call('GET', o.body.yes.symbol);
  assert.equal(pic.status, 200); assert.equal(pic.type, 'image/webp');
  const au = await call('GET', o.body.no.audio);
  assert.equal(au.type, 'audio/wav');
  assert.equal((await call('GET', '/symbols/../server.mjs')).status, 404);
});

test('answers are recorded, listed newest first, and cleared with the PIN', async t => {
  const { server, call } = await start(); t.after(() => server.close());
  const q = (await call('POST', '/api/questions', { text: 'Is it play time?', lang: 'en' }, PIN)).body;
  assert.equal((await call('POST', '/api/answers', { questionId: q.id, answer: 'maybe' })).status, 422);
  assert.equal((await call('POST', '/api/answers', { questionId: 'nope', answer: 'yes' })).status, 404);
  await call('POST', '/api/answers', { questionId: q.id, answer: 'yes', ms: 2100 });
  await call('POST', '/api/answers', { questionId: q.id, answer: 'no' });
  const list = (await call('GET', '/api/answers')).body;
  assert.deepEqual(list.map(a => a.answer), ['no', 'yes']);
  assert.equal(list[1].ms, 2100); assert.equal(list[0].question, 'Is it play time?');
  assert.equal((await call('DELETE', '/api/answers')).status, 401);
  assert.equal((await call('DELETE', '/api/answers', null, PIN)).status, 200);
  assert.deepEqual((await call('GET', '/api/answers')).body, []);
});

test('edit, reorder, delete; data survives a restart', async t => {
  const s1 = await start();
  const a = (await s1.call('POST', '/api/questions', { text: 'Do you want milk?', lang: 'en' }, PIN)).body;
  const b = (await s1.call('POST', '/api/questions', { text: 'Do you want rice?', lang: 'en' }, PIN)).body;
  assert.equal((await s1.call('PUT', `/api/questions/${a.id}`, { text: 'What is this?' }, PIN)).status, 422);
  assert.equal((await s1.call('PUT', `/api/questions/${a.id}`, { text: 'Do you want juice?' }, PIN)).body.text, 'Do you want juice?');
  await s1.call('POST', `/api/questions/${b.id}/move`, { to: 0 }, PIN);
  assert.deepEqual((await s1.call('GET', '/api/questions')).body.map(q => q.id), [b.id, a.id]);
  s1.server.close();
  // restart on the same data file
  const { createServer: cs } = await import('../server.mjs');
  const again = cs({ dataFile: path.join(s1.tmp, 'store.json'), modelDir: path.join(s1.tmp, 'models'), cacheDir: path.join(s1.tmp, 'cache'), pin: '1234' });
  assert.deepEqual(again.store.questions().map(q => q.text), ['Do you want rice?', 'Do you want juice?']);
  assert.equal(again.store.deleteQuestion(b.id), true);
  assert.equal(again.store.questions().length, 1);
});

test('question pictures (PNG only, removed when the text changes), avatar layers, fonts and Yes/No pictures', async t => {
  const { server, call } = await start(); t.after(() => server.close());
  const q = (await call('POST', '/api/questions', { text: 'Do you want water?', lang: 'en' }, PIN)).body;
  assert.equal(q.image, null);
  const base = `http://127.0.0.1:${server.address().port}`;
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(20)]);
  const put = (body, headers = PIN) => fetch(`${base}/api/questions/${q.id}/image`, { method: 'PUT', headers: { 'Content-Type': 'image/png', ...headers }, body });
  assert.equal((await put(png, {})).status, 401);
  assert.equal((await put(Buffer.from('not a png at all'))).status, 415);
  const ok = await put(png); assert.equal(ok.status, 200);
  assert.equal((await ok.json()).image, `/api/questions/${q.id}/image`);
  const got = await call('GET', `/api/questions/${q.id}/image`);
  assert.equal(got.type, 'image/png'); assert.deepEqual(got.body, png);
  await call('PUT', `/api/questions/${q.id}`, { text: 'Do you want juice?' }, PIN);
  assert.equal((await call('GET', `/api/questions/${q.id}`)).body.image, null, 'old picture dropped after edit');
  for (const f of ['body', 'mouth_closed', 'mouth_half', 'mouth_open', 'eyes_closed'])
    assert.equal((await call('GET', `/avatar/${f}.png`)).type, 'image/png', f);
  assert.equal((await call('GET', '/fonts/tamil-bold.woff2')).type, 'font/woff2');
  const o = (await call('GET', '/api/options?lang=kn')).body;
  assert.equal((await call('GET', o.yes.textImage)).type, 'image/png');
  assert.equal((await call('GET', '/text-image.js')).status, 200);
});
