import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { tokenize, wav, createTTS } from '../lib/tts.mjs';

const FIX = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures');
const cfg = n => JSON.parse(fs.readFileSync(path.join(FIX, n + '.json'), 'utf8'));

test('tokenize: like VitsTokenizer (blank between tokens, lower-case, unknown dropped)', () => {
  const en = cfg('eng');
  // "Hi!" -> h i (H lower-cased, ! dropped) -> [pad h pad i pad]
  assert.deepEqual(tokenize('Hi!', en), [0, 6, 0, 18, 0]);
  const ta = cfg('tam');
  // வேணுமா = வ ே ண ு ம ா
  assert.deepEqual(tokenize('வேணுமா?', ta).filter((_, i) => i % 2), [17, 8, 48, 51, 26, 9]);
  assert.equal(tokenize('வேணுமா?', ta).length, 13);
});

test('wav: valid 16-bit mono header and length', () => {
  const b = wav(Float32Array.of(0, 0.5, -0.5, 2), 16000);
  assert.equal(b.toString('ascii', 0, 4), 'RIFF');
  assert.equal(b.readUInt32LE(24), 16000);
  assert.equal(b.length, 44 + 8);
  assert.equal(b.readInt16LE(44 + 6), 32767);        // clipped
});

function fakeDir() {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'bol-models-'));
  for (const l of ['eng', 'tam']) {
    fs.copyFileSync(path.join(FIX, 'fake.onnx'), path.join(d, l + '.onnx'));
    fs.copyFileSync(path.join(FIX, l + '.json'), path.join(d, l + '.json'));
  }
  return d;
}

test('synth with a model: WAV out, slower speed is longer, results cached', async () => {
  process.env.BOL_ESPEAK = 'off';
  const tts = createTTS({ modelDir: fakeDir(), cacheDir: fs.mkdtempSync(path.join(os.tmpdir(), 'bol-c-')) });
  assert.deepEqual(tts.status(), { en: 'mms', hi: 'no-voice', ta: 'mms', kn: 'no-voice' });
  const a = await tts.synth('Do you want water?', 'en');
  assert.equal(a.engine, 'mms'); assert.equal(a.cached, false);
  assert.equal(a.wav.toString('ascii', 8, 12), 'WAVE');
  const slow = await tts.synth('Do you want water?', 'en', { speed: 0.5 });
  assert.ok(slow.seconds > a.seconds * 1.9, `slow ${slow.seconds} vs ${a.seconds}`);
  const again = await tts.synth('Do you want water?', 'en');
  assert.equal(again.cached, true);
  assert.deepEqual(again.wav, a.wav);
  await assert.rejects(tts.synth('நீர்', 'kn'), e => e.code === 'no-voice');
  await assert.rejects(tts.synth('!!!', 'en'), e => e.code === 'empty');
});
