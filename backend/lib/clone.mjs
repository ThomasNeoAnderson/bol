// clone.mjs — questions spoken in a caregiver's own (cloned) voice, made by Mimvox.
//
// Mimvox (https://github.com/tarpetos/mimvox) is a separate desktop app that clones a
// voice from the person's own recordings and runs entirely on this computer. Bol does
// not include it: the caregiver installs it, records their voice in it, and turns on
// its local API (Settings > API, or `mimvox-server`). Bol then asks it for speech over
// HTTP, the same way any program would:
//
//   GET  /health                 is it running?
//   GET  /v1/audio/voices        the voices made in Mimvox
//   POST /v1/audio/speech        {model, input, voice, language, response_format, speed} -> audio
//
// Licences: Mimvox is PolyForm Noncommercial 1.0.0 and its OmniVoice weights are
// CC BY-NC 4.0, so this path is for non-commercial use, and only with the voice owner's
// explicit permission (Bol records that permission before using a voice).
//
// Speech is converted to 16-bit mono WAV (what the game reads) and kept in a cache
// folder per voice, so withdrawing permission can delete every clip of that voice.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { toPcm16Mono, seconds } from './wavutil.mjs';

export const DEFAULT_URL = 'http://127.0.0.1:8765';
const SPEED_MIN = 0.8, SPEED_MAX = 1.3;          // what Mimvox accepts (it clamps to this)

const err = (code, message, extra = {}) => Object.assign(new Error(message), { code, ...extra });
/** A voice id as Bol stores it and puts in file names. */
export const safeVoiceId = v => typeof v === 'string' && /^[\w.-]{1,80}$/.test(v) && v !== '.' && v !== '..';

/**
 * @param {{url?: string, token?: string, cacheDir: string, timeoutMs?: number, fetchImpl?: typeof fetch}} o
 */
export function createCloner({ url = DEFAULT_URL, token = null, cacheDir, timeoutMs = 20 * 60 * 1000, fetchImpl = fetch } = {}) {
  url = String(url).replace(/\/+$/, '');
  fs.mkdirSync(cacheDir, { recursive: true });
  let queue = Promise.resolve();                 // Mimvox makes one speech at a time
  const pending = new Map();                     // cache file -> Promise, so a clip is never made twice at once

  async function call(p, { method = 'GET', body = null, ms = 4000 } = {}) {
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), ms);
    try {
      const headers = {};
      if (token) headers.Authorization = 'Bearer ' + token;
      if (body) headers['Content-Type'] = 'application/json';
      const r = await fetchImpl(url + p, { method, headers, body: body ? JSON.stringify(body) : undefined, signal: ac.signal });
      return r;
    } catch (e) {
      throw err('clone-unavailable', ac.signal.aborted
        ? `Mimvox at ${url} did not answer in time.`
        : `Mimvox is not running at ${url}. Start it and turn on its API (Settings > API).`);
    } finally { clearTimeout(timer); }
  }
  async function failure(r) {
    let msg = `Mimvox answered ${r.status}`;
    try { const j = await r.json(); msg = (j.error && j.error.message) || j.message || msg; } catch (e) { /* not JSON */ }
    if (r.status === 401 || r.status === 403) return err('clone-unauthorized', 'Mimvox asks for its API token: set MIMVOX_API_TOKEN (mimvox-server token show).');
    if (r.status === 404) return err('voice-not-found', 'Mimvox has no such voice: ' + msg);
    if (r.status === 503 || r.status === 409) return err('clone-not-ready', 'Mimvox is not ready: ' + msg);
    return err('clone-failed', msg);
  }

  /** Is Mimvox reachable? Never throws. */
  async function status() {
    try {
      const r = await call('/health', { ms: 2500 });
      if (!r.ok) return { engine: 'mimvox', url, available: false, error: (await failure(r)).message };
      return { engine: 'mimvox', url, available: true };
    } catch (e) { return { engine: 'mimvox', url, available: false, error: e.message }; }
  }

  /** The voices made in Mimvox: [{id, name, language, trained}]. Throws if unreachable. */
  async function voices() {
    const r = await call('/v1/audio/voices', { ms: 5000 });
    if (!r.ok) throw await failure(r);
    const j = await r.json();
    const list = Array.isArray(j) ? j : (j.voices || []);
    return list.filter(v => v && safeVoiceId(v.id)).map(v => ({
      id: v.id, name: String(v.name || v.id).slice(0, 80), language: v.language || null, trained: !!v.trained,
    }));
  }

  const effSpeed = s => Math.round(Math.max(SPEED_MIN, Math.min(SPEED_MAX, Number(s) || 1)) * 100) / 100;
  function fileFor(text, lang, voice, speed) {
    if (!safeVoiceId(voice)) throw err('bad-voice', 'Not a valid voice id.');
    const key = crypto.createHash('sha256').update(['mimvox', voice, lang, effSpeed(speed), text].join('\u0000')).digest('hex').slice(0, 24);
    return path.join(cacheDir, voice, key + '.wav');
  }

  /** The cached clip, or null. Never contacts Mimvox. */
  function cached(text, lang, voice, { speed = 1 } = {}) {
    const f = fileFor(text, lang, voice, speed);
    return fs.existsSync(f) ? fs.readFileSync(f) : null;
  }

  /** Speak text in a cloned voice. Resolves {wav, engine:'mimvox', cached, seconds}. */
  async function synth(text, lang, voice, { speed = 1 } = {}) {
    const f = fileFor(text, lang, voice, speed);
    if (fs.existsSync(f)) { const b = fs.readFileSync(f); return { wav: b, engine: 'mimvox', cached: true, seconds: seconds(b) }; }
    if (pending.has(f)) return pending.get(f);
    const job = queue.then(async () => {
      if (fs.existsSync(f)) return fs.readFileSync(f);
      const r = await call('/v1/audio/speech', { method: 'POST', ms: timeoutMs, body: {
        model: 'mimvox', input: text, voice, language: lang, response_format: 'wav', speed: effSpeed(speed),
      } });
      if (!r.ok) throw await failure(r);
      const wav = toPcm16Mono(Buffer.from(await r.arrayBuffer()));
      fs.mkdirSync(path.dirname(f), { recursive: true });
      fs.writeFileSync(f + '.tmp', wav); fs.renameSync(f + '.tmp', f);
      return wav;
    });
    queue = job.catch(() => {});
    const p = job.then(wav => ({ wav, engine: 'mimvox', cached: false, seconds: seconds(wav) }));
    pending.set(f, p);
    p.catch(() => {}).finally(() => pending.delete(f));
    return p;
  }

  /** Delete every cached clip of a voice (when its owner withdraws permission). */
  function forget(voice) {
    if (!safeVoiceId(voice)) return 0;
    const dir = path.join(cacheDir, voice);
    const n = fs.existsSync(dir) ? fs.readdirSync(dir).length : 0;
    fs.rmSync(dir, { recursive: true, force: true });
    return n;
  }

  return { url, status, voices, cached, synth, forget, isMaking: () => pending.size };
}
