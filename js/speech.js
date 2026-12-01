// speech.js — reliable voice output.
//
// Order of preference for each word:
//   1. a caregiver recording attached to the button
//   2. the browser's speech synthesis in the chosen language
//   3. Bol's built-in recording of the word in the chosen language (the eSpeak
//      clips in api/v1/audio), only if its text still matches the button. Many
//      phones and PCs have no Hindi, Tamil or Kannada voice; without this they
//      would speak English instead.
//   4. speech synthesis in the language's fallback (from languages.json),
//      only when the words also have text in that language
//   5. no sound possible -> the sentence is shown in large text on screen
// Every fallback is reported back to the caller so the app can show a visible
// message. Nothing here fails silently: every path either plays sound or
// returns a problem description.

import { getMediaBlob } from './store.js';
import { langInfo, languages, t } from './i18n.js';
import { hasText, labelOf, norm, segments as splitSegments } from './core.js';

let voicesCache = null;
// After synthesis fails to start, skip it for 30 s so each tap does not wait
// another 3 s before falling back. Cleared when the voice list changes.
const brokenUntil = {};

/** Voices load asynchronously in most browsers; wait up to 2 s for them. */
export function getVoices() {
  if (!('speechSynthesis' in window)) return Promise.resolve([]);
  const now = speechSynthesis.getVoices();
  if (now.length) { voicesCache = now; return Promise.resolve(now); }
  if (voicesCache) return Promise.resolve(voicesCache);
  return new Promise(resolve => {
    const done = () => { voicesCache = speechSynthesis.getVoices(); resolve(voicesCache); };
    speechSynthesis.addEventListener('voiceschanged', done, { once: true });
    setTimeout(done, 2000);
  });
}

if ('speechSynthesis' in window) {
  // Refresh when the user installs a new voice while the app is open.
  speechSynthesis.addEventListener('voiceschanged', () => {
    voicesCache = speechSynthesis.getVoices();
    for (const k of Object.keys(brokenUntil)) brokenUntil[k] = 0;
  });
}

/** Pick the best voice for a language code. Returns {voice, status} where status
 *  is 'ok', 'no-voice' (voices exist but none for this language), or
 *  'unknown' (browser reports no voices at all — we will still try). */
export async function pickVoice(lang) {
  const voices = await getVoices();
  if (!voices.length) return { voice: null, status: 'unknown' };
  // Try each code in languages.json order (e.g. ta-IN, then ta), preferring
  // voices that work offline (localService).
  const norm = v => v.lang.replace('_', '-').toLowerCase();
  for (const code of langInfo(lang).speech) {
    const c = code.toLowerCase();
    const match = v => (c.includes('-') ? norm(v) === c : norm(v).split('-')[0] === c);
    const voice = voices.find(v => match(v) && v.localService) || voices.find(match);
    if (voice) return { voice, status: 'ok' };
  }
  return { voice: null, status: 'no-voice' };
}

/** Speak one piece of text. Resolves {ok:true} or {ok:false, reason}.
 *  Uses timeouts because some browsers never fire 'start' or 'end'. */
export async function speakText(text, lang, rate = 0.9, force = false) {
  if (!('speechSynthesis' in window)) return { ok: false, reason: 'unsupported' };
  const { voice, status } = await pickVoice(lang);
  if (status === 'no-voice') return { ok: false, reason: 'no-voice' };
  if (!force && Date.now() < (brokenUntil[lang] || 0)) return { ok: false, reason: 'no-start' };

  return new Promise(resolve => {
    let started = false, finished = false;
    let startTimer, endTimer, keepAlive;
    const finish = result => {
      if (finished) return;
      finished = true;
      clearTimeout(startTimer); clearTimeout(endTimer); clearInterval(keepAlive);
      resolve(result);
    };
    try {
      speechSynthesis.cancel();              // clears a stuck queue (Chrome bug)
      const u = new SpeechSynthesisUtterance(text);
      u.lang = voice ? voice.lang : langInfo(lang).speech[0];
      if (voice) u.voice = voice;
      u.rate = rate;
      u.onstart = () => { started = true; };
      u.onend = () => finish({ ok: true });
      u.onerror = e => {
        // 'interrupted'/'canceled' mean WE stopped it (new tap): not a failure.
        if (e.error === 'interrupted' || e.error === 'canceled') finish({ ok: true, interrupted: true });
        else finish({ ok: false, reason: e.error || 'error' });
      };
      speechSynthesis.speak(u);
    } catch (e) {
      finish({ ok: false, reason: 'error' });
      return;
    }
    if (finished) return;
    // If speech has not started after 3 s, treat it as a failure.
    startTimer = setTimeout(() => {
      if (!started && !speechSynthesis.speaking) {
        speechSynthesis.cancel();
        brokenUntil[lang] = Date.now() + 30000;
        finish({ ok: false, reason: 'no-start' });
      }
    }, 3000);
    // Safety net: never wait forever for 'end'.
    endTimer = setTimeout(() => finish({ ok: true }), 4000 + text.length * 250);
    // Chrome pauses long utterances after ~15 s; nudging it keeps it going.
    keepAlive = setInterval(() => { if (speechSynthesis.speaking) speechSynthesis.resume(); }, 5000);
  });
}

let currentAudio = null;
// Increases every time speech is stopped; a running sentence checks it so an
// old sentence never keeps talking over a new one.
let generation = 0;

/** Play a recorded clip by media id. Resolves {ok} — never rejects. */
export async function playRecording(mediaId) {
  let blob;
  try { blob = await getMediaBlob(mediaId); } catch (e) { return { ok: false, reason: 'missing-recording' }; }
  if (!blob) return { ok: false, reason: 'missing-recording' };
  return playBlob(blob, 1);
}

/** Play an audio blob at a playback speed. Resolves {ok} — never rejects. */
function playBlob(blob, speed) {
  const url = URL.createObjectURL(blob);
  return new Promise(resolve => {
    const audio = new Audio(url);
    audio.playbackRate = speed;           // pitch is kept by default
    currentAudio = audio;
    let done = false, t;
    const finish = r => { if (done) return; done = true; clearTimeout(t); URL.revokeObjectURL(url); resolve(r); };
    audio.onended = () => finish({ ok: true });
    audio.onpause = () => finish({ ok: true });     // stopped by stopAll()
    audio.onerror = () => finish({ ok: false, reason: 'bad-recording' });
    // Recordings are capped at 10 s, so this means something is stuck.
    t = setTimeout(() => { audio.pause(); finish({ ok: true }); }, 15000 / Math.min(speed, 1));
    audio.play().catch(() => finish({ ok: false, reason: 'play-blocked' }));
  });
}

// ------------------------------------------------ built-in recordings ---
// Kept in their own cache, which the service worker never deletes, so they
// work offline. Each file is stored under its URL plus ?v=<hash>, so a clip
// that was regenerated is fetched again and the old copy removed.
const CLIP_DIR = 'api/v1/audio/';
const CLIP_CACHE = 'bol-audio';
let clipIndex = null;          // Promise<{lang: {id: [{file, text, v}]}}>

const clipURL = (file, sha) => new URL(CLIP_DIR + file + '?v=' + sha.slice(0, 12), location.href).href;
const openClipCache = () => ('caches' in window ? caches.open(CLIP_CACHE).catch(() => null) : Promise.resolve(null));

function loadClipIndex() {
  if (clipIndex) return clipIndex;
  clipIndex = (async () => {
    const url = new URL(CLIP_DIR + 'manifest.json', location.href).href;
    const cache = await openClipCache();
    let files = null;
    try {
      const res = await fetch(url, { cache: 'no-cache' });
      if (res.ok) { if (cache) await cache.put(url, res.clone()); files = (await res.json()).files; }
    } catch (e) {}
    if (!files && cache) {
      try { const hit = await cache.match(url); if (hit) files = (await hit.json()).files; } catch (e) {}
    }
    const index = {};
    for (const [file, f] of Object.entries(files || {})) {
      const [lang, name] = file.split('/');
      const id = name.replace(/\.mp3$/, '').replace(/\.alt\d+$/, '');
      ((index[lang] ||= {})[id] ||= []).push({ file, text: norm(f.text), url: clipURL(file, f.sha256) });
    }
    if (!files) clipIndex = null;          // offline and never downloaded: try again later
    return index;
  })();
  return clipIndex;
}

/** The built-in clip for an item in a language, or null. An item names its
 *  clip by button id (bid) or explicitly (clip); the clip is used only if it
 *  says exactly the item's current words, so an edited button never plays
 *  the old word. */
async function clipFor(item, lang) {
  const id = item.clip || item.bid;
  if (!id || !hasText(item, lang)) return null;
  const want = norm(labelOf(item, lang));
  const list = ((await loadClipIndex())[lang] || {})[id] || [];
  const hit = list.find(c => c.text === want);
  return hit ? hit.url : null;
}

async function clipBlob(url) {
  const cache = await openClipCache();
  let res = cache ? await cache.match(url).catch(() => null) : null;
  if (!res) {
    res = await fetch(url).catch(() => null);
    if (!res || !res.ok) return null;
    if (cache) cache.put(url, res.clone()).catch(() => {});
  }
  return res.blob();
}

/** Download every built-in clip for a language the device cannot speak, so
 *  they also work offline later. Runs in the background; safe to call often. */
export async function prepareClips(lang) {
  if (!('caches' in window)) return { stored: 0 };
  const { status } = await pickVoice(lang);
  if (status === 'ok') return { stored: 0, skipped: 'voice' };
  const index = await loadClipIndex();
  const all = Object.values(index).flatMap(byId => Object.values(byId).flat()).map(c => c.url);
  const mine = Object.values(index[lang] || {}).flat().map(c => c.url);
  const cache = await openClipCache();
  if (!cache || !mine.length) return { stored: 0 };
  const have = new Set((await cache.keys()).map(r => r.url));
  const todo = mine.filter(u => !have.has(u));
  let stored = 0, i = 0;
  const worker = async () => {
    while (i < todo.length) {
      const u = todo[i++];
      try { const r = await fetch(u); if (r.ok) { await cache.put(u, r); stored++; } } catch (e) { i = todo.length; }
    }
  };
  await Promise.all([worker(), worker(), worker(), worker()]);
  // Remove clips that were regenerated or removed (a new ?v= replaced them).
  const keep = new Set(all);
  for (const r of await cache.keys()) if (r.url.endsWith('.mp3') || r.url.includes('.mp3?')) {
    if (!keep.has(r.url)) await cache.delete(r);
  }
  return { stored, total: mine.length };
}

/** Split items, in order, into runs that have a built-in clip and runs that
 *  do not, so each run can be voiced the best available way. */
async function planClipRuns(items, lang) {
  const runs = [];           // [{clips: bool, items: [...] }]
  for (const it of items) {
    const url = await clipFor(it, lang);
    const last = runs[runs.length - 1];
    if (last && last.clips === !!url) last.items.push({ it, url });
    else runs.push({ clips: !!url, items: [{ it, url }] });
  }
  return runs;
}

/** Built-in clips were recorded at about the Normal speed (0.9). */
const clipSpeed = rate => Math.max(0.5, Math.min(2, (rate || 0.9) / 0.9));
// Tell the user once per language per session that the built-in voice is used.
const clipNoticeShown = new Set();

export function stopAll() {
  generation++;
  try { speechSynthesis.cancel(); } catch (e) {}
  if (currentAudio) { currentAudio.pause(); currentAudio = null; }
}

const textOf = (item, lang) => labelOf(item, lang).trim();
// Only fall back to another language's voice when every word really has text
// in that language (typed Tamil must never be read by an English voice):
// hasText() in core.js.

/**
 * Speak a list of sentence items: [{text: {en, hi, …}, audio}].
 * Consecutive items without recordings are joined into one utterance so the
 * sentence sounds natural. Returns {problems: [...], shown: bool} where
 * 'shown' means some words could not be voiced and must be shown on screen.
 */
export async function speakItems(items, lang, rate) {
  const problems = [];
  const unvoiced = [];
  const myGen = generation;
  const cancelled = () => generation !== myGen;

  // Split into segments: recording | run of text (core.js)
  const segments = splitSegments(items);

  for (const seg of segments) {
    if (cancelled()) break;
    if (seg.type === 'rec') {
      const r = await playRecording(seg.item.audio);
      if (r.ok || cancelled()) continue;
      problems.push({ reason: r.reason });
      seg.items = [seg.item]; // recording broken: fall through to synthesis
    }
    // 1) chosen language
    let r = await speakText(seg.items.map(i => textOf(i, lang)).join(' '), lang, rate);
    if (r.ok || cancelled()) continue;
    // 2) built-in recordings in the chosen language, word by word, in order;
    //    words without one go on to the fallback voice (3) or the screen (4).
    const runs = await planClipRuns(seg.items, lang);
    let usedClips = false, reported = false;
    for (const run of runs) {
      if (cancelled()) break;
      const items = run.items.map(x => x.it);
      if (run.clips) {
        let failed = [];
        for (const { it, url } of run.items) {
          if (cancelled()) break;
          const blob = await clipBlob(url);
          const p = blob ? await playBlob(blob, clipSpeed(rate)) : { ok: false };
          if (p.ok) usedClips = true; else failed.push(it);
        }
        if (!failed.length) continue;
        items.splice(0, items.length, ...failed);
      }
      if (!reported) { problems.push({ reason: r.reason, lang }); reported = true; }
      // 3) fallback language, if the words exist in it
      const alt = langInfo(lang).fallback;
      if (alt && alt !== lang && items.every(i => hasText(i, alt))) {
        const r2 = await speakText(items.map(i => textOf(i, alt)).join(' '), alt, rate);
        if (r2.ok) { problems.push({ reason: 'used-other-language', lang: alt }); continue; }
      }
      // 4) nothing worked for these words
      unvoiced.push(...items);
    }
    if (usedClips && !clipNoticeShown.has(lang)) {
      clipNoticeShown.add(lang);
      problems.push({ reason: 'used-clips', lang });
    }
  }
  return { problems, unvoiced };
}

/** Turn problems into one short, plain message for the user/caregiver. */
export function describeProblems(problems) {
  if (!problems.length) return '';
  const reasons = new Set(problems.map(p => p.reason));
  const name = code => langInfo(code).name;
  const parts = [];
  if (reasons.has('unsupported')) parts.push(t('voice.unsupported'));
  if (reasons.has('no-voice')) {
    const langs = [...new Set(problems.filter(p => p.reason === 'no-voice').map(p => name(p.lang)))];
    parts.push(t('voice.noVoice', { lang: langs.join(' / ') }));
  }
  if (reasons.has('no-start') || reasons.has('error') || reasons.has('synthesis-failed'))
    parts.push(t('voice.noStart'));
  if (reasons.has('missing-recording') || reasons.has('bad-recording')) parts.push(t('voice.badRecording'));
  if (reasons.has('play-blocked')) parts.push(t('voice.blocked'));
  if (reasons.has('used-clips')) {
    const langs = [...new Set(problems.filter(p => p.reason === 'used-clips').map(p => name(p.lang)))];
    parts.push(t('voice.usingClips', { lang: langs.join(' / ') }));
    if (reasons.size === 1) return parts.join(' ');   // only information, nothing failed
  }
  if (reasons.has('used-other-language')) {
    const used = problems.find(p => p.reason === 'used-other-language').lang;
    parts.push(t('voice.usedOther', { lang: name(used) }));
  }
  if (!parts.length) return '';
  return parts.join(' ') + ' ' + t('voice.recordingsUsed');
}

/** For Settings -> Test voice: per-language status, speaking a sample in
 *  every language that has a voice. Returns
 *  {available, count, langs: [{code, name, status: 'ok'|'missing'|'failed', voice, reason}]} */
export async function testVoices(rate) {
  const voices = await getVoices();
  const result = { available: 'speechSynthesis' in window, count: voices.length, langs: [] };
  for (const l of languages()) {
    const { voice, status } = await pickVoice(l.code);
    if (status === 'no-voice') { result.langs.push({ code: l.code, name: l.name, status: 'missing' }); continue; }
    const r = await speakText(l.sample, l.code, rate, true);
    result.langs.push({ code: l.code, name: l.name, status: r.ok ? 'ok' : 'failed',
      voice: voice ? `${voice.name} (${voice.lang})` : '', reason: r.reason });
  }
  return result;
}
