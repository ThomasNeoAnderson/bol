// tts.mjs — text to speech that runs entirely on this computer.
//
// Voices: Meta's MMS-TTS (VITS) models for English, Hindi, Tamil and Kannada,
// as ONNX files in backend/models/ (download with `npm run models`). They run
// with onnxruntime-web (WebAssembly), which needs no native install and works
// the same on Windows, macOS and Linux. Nothing is sent over the internet.
// If a language's model is missing, eSpeak NG is used when installed (robotic);
// otherwise that language reports 'no-voice'.
//
// Licence of the MMS weights: CC-BY-NC 4.0 (non-commercial).

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import os from 'node:os';
import { execFileSync, spawnSync } from 'node:child_process';
// The native runtime (onnxruntime-node) is about 6x faster; it is an optional
// dependency, so if it cannot be installed the WebAssembly one is used instead.
let ort, RUNTIME;
try { ort = await import('onnxruntime-node'); RUNTIME = 'native'; }
catch (e) {
  ort = await import('onnxruntime-web'); RUNTIME = 'wasm';
  ort.env.wasm.numThreads = Math.max(1, Math.min(4, os.cpus().length));
}
if (process.env.BOL_RUNTIME === 'wasm' && RUNTIME !== 'wasm') {      // for tests / comparison
  ort = await import('onnxruntime-web'); RUNTIME = 'wasm';
}
export { RUNTIME };

export const MODEL_FILES = { en: 'eng', hi: 'hin', ta: 'tam', kn: 'kan' };
const ESPEAK_VOICES = { en: 'en-gb', hi: 'hi', ta: 'ta', kn: 'kn' };

/** Turn text into the model's token ids, exactly like transformers' VitsTokenizer:
 *  NFC; characters not in the vocabulary are lower-cased (normalize) and then
 *  dropped if still unknown; a pad id is placed between and around tokens. */
export function tokenize(text, cfg) {
  const vocab = cfg.vocab;
  const keys = Object.keys(vocab).sort((a, b) => b.length - a.length);   // longest first
  let s = String(text).normalize('NFC');
  if (cfg.lower) s = s.toLowerCase();
  const chars = [];
  for (let i = 0; i < s.length;) {
    let hit = cfg.normalize ? keys.find(k => k.length > 1 && s.startsWith(k, i)) : null;
    if (hit) { chars.push(hit); i += hit.length; continue; }
    const cp = String.fromCodePoint(s.codePointAt(i));
    chars.push(cfg.normalize && !(cp in vocab) ? cp.toLowerCase() : cp);
    i += cp.length;
  }
  const ids = chars.filter(c => c in vocab && c !== '<unk>').map(c => vocab[c]);
  if (!cfg.add_blank) return ids;
  const out = new Array(ids.length * 2 + 1).fill(cfg.pad ?? 0);
  ids.forEach((id, k) => { out[2 * k + 1] = id; });
  return out;
}

/** 16-bit mono PCM WAV from float samples in [-1, 1]. */
export function wav(samples, rate) {
  const n = samples.length, buf = Buffer.alloc(44 + n * 2);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + n * 2, 4); buf.write('WAVE', 8);
  buf.write('fmt ', 12); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(rate, 24); buf.writeUInt32LE(rate * 2, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34);
  buf.write('data', 36); buf.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) buf.writeInt16LE(Math.round(Math.max(-1, Math.min(1, samples[i])) * 32767), 44 + i * 2);
  return buf;
}

function findEspeak() {
  const p = process.env.BOL_ESPEAK;
  if (p === 'off') return null;
  const cmd = p || 'espeak-ng';
  const r = spawnSync(cmd, ['--version'], { encoding: 'utf8' });
  return r.status === 0 ? cmd : null;
}

/**
 * @param {{modelDir: string, cacheDir?: string, modelFile?: (code) => string}} opts
 */
export function createTTS({ modelDir, cacheDir = path.join(os.tmpdir(), 'bol-tts-cache'), modelFile } = {}) {
  const sessions = {};          // lang -> Promise<{session, cfg}>
  const queue = {};             // lang -> Promise (one synthesis at a time per voice)
  const espeak = findEspeak();
  fs.mkdirSync(cacheDir, { recursive: true });
  const files = lang => {
    const base = modelFile ? modelFile(lang) : MODEL_FILES[lang];
    return { onnx: path.join(modelDir, base + '.onnx'), json: path.join(modelDir, base + '.json') };
  };
  const hasModel = lang => { const f = files(lang); return fs.existsSync(f.onnx) && fs.existsSync(f.json); };

  function load(lang) {
    if (!sessions[lang]) sessions[lang] = (async () => {
      const f = files(lang);
      const cfg = JSON.parse(fs.readFileSync(f.json, 'utf8'));
      const session = await ort.InferenceSession.create(fs.readFileSync(f.onnx));
      return { session, cfg };
    })().catch(e => { delete sessions[lang]; throw e; });
    return sessions[lang];
  }

  /** Which engine each language will use right now. */
  function status() {
    return Object.fromEntries(Object.keys(MODEL_FILES).map(l =>
      [l, hasModel(l) ? 'mms' : espeak ? 'espeak' : 'no-voice']));
  }

  async function runModel(text, lang, speed) {
    const { session, cfg } = await load(lang);
    const ids = tokenize(text, cfg);
    if (ids.filter((_, i) => i % 2).length === 0) throw Object.assign(new Error('nothing to say'), { code: 'empty' });
    const feeds = { input_ids: new ort.Tensor('int64', BigInt64Array.from(ids.map(BigInt)), [1, ids.length]) };
    if (session.inputNames.includes('speed')) feeds.speed = new ort.Tensor('float32', Float32Array.of(speed), []);
    const out = await session.run(feeds);
    const samples = out[session.outputNames[0]].data;
    return { samples, rate: cfg.sampling_rate || 16000 };
  }

  function runEspeak(text, lang, speed) {
    const tmp = path.join(os.tmpdir(), `bol-espeak-${process.pid}-${Date.now()}.wav`);
    execFileSync(espeak, ['-v', ESPEAK_VOICES[lang], '-s', String(Math.round(150 * speed)), '-w', tmp, text]);
    const buf = fs.readFileSync(tmp); fs.unlinkSync(tmp);
    return buf;
  }

  /**
   * Speak text in a language. Resolves {wav: Buffer, engine, seconds, cached}.
   * speed: 0.5 (slow) … 2 (fast), 1 = normal.
   */
  async function synth(text, lang, { speed = 1 } = {}) {
    if (!(lang in MODEL_FILES)) throw Object.assign(new Error('unknown language'), { code: 'unknown-language' });
    speed = Math.max(0.5, Math.min(2, Number(speed) || 1));
    const engine = status()[lang];
    if (engine === 'no-voice') throw Object.assign(new Error(`no voice for ${lang}: run npm run models`), { code: 'no-voice' });
    const key = crypto.createHash('sha256').update([engine, lang, speed, text].join('\u0000')).digest('hex').slice(0, 24);
    const file = path.join(cacheDir, key + '.wav');
    if (fs.existsSync(file)) { const b = fs.readFileSync(file); return { wav: b, engine, cached: true, seconds: (b.length - 44) / 2 / b.readUInt32LE(24) }; }
    const job = (queue[lang] || Promise.resolve()).then(async () => {
      if (engine === 'espeak') return runEspeak(text, lang, speed);
      const { samples, rate } = await runModel(text, lang, speed);
      return wav(samples, rate);
    });
    queue[lang] = job.catch(() => {});
    const buf = await job;
    fs.writeFileSync(file, buf);
    return { wav: buf, engine, cached: false, seconds: (buf.length - 44) / 2 / buf.readUInt32LE(24) };
  }

  /** Load the installed voices now, so the first question is not slow. */
  const warm = () => Promise.all(Object.keys(MODEL_FILES).filter(hasModel).map(l => load(l).catch(() => {})));

  return { synth, status, hasModel, warm };
}
