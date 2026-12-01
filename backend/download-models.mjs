#!/usr/bin/env node
// download-models.mjs — fetch the offline voices (about 58 MB per language).
//
//   npm run models            # English, Hindi, Tamil, Kannada (~231 MB)
//   npm run models -- hi ta   # only some languages
//
// Source: int8 ONNX exports of Meta's MMS-TTS on Hugging Face, pinned to one
// revision, and checked against their published hashes before use.
// Licence of the weights: CC-BY-NC 4.0 (non-commercial only).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'models');
const REPO = 'https://huggingface.co/aryanmaurya283/mms-tts-indic-onnx/resolve/f13662886d65e5c1addbd6e58f541702b1d034c8/';
// sha256 of the .onnx files; git blob sha1 of the .json files (as listed by Hugging Face).
const FILES = {
  en: { base: 'eng', onnx: '99c2ed6a8106c9f3e04670cdb37414bbf01f94baa2b787f57dc75a8ca38820ff', json: '339f1a321da7343f410bc5d66adcc43b1135ff57' },
  hi: { base: 'hin', onnx: '785618adb92c93c85b56c05d7275c179ca0e1e5dcaa2522df1e96954e56e2cb8', json: 'aa46207a0f3846a9f5762bce3560b78016b5b2e9' },
  ta: { base: 'tam', onnx: '50a914d1d36cf0d84d9c2a87010634fea72aec1399cf89320aef3a12546d09c5', json: '37159b9eea2c8a75c198b65e1bc597e91c85425d' },
  kn: { base: 'kan', onnx: '29783570a5bbf3874247ffc881838085b8d10a89b2ea28b3f5d0f881262292ea', json: '9dbba2f1affc948f948c4f50ac5fdf66210a5ade' },
};
const sha256 = b => crypto.createHash('sha256').update(b).digest('hex');
const gitBlob = b => crypto.createHash('sha1').update(`blob ${b.length}\0`).update(b).digest('hex');

export function verify(file, kind, expected) {
  if (!fs.existsSync(file)) return false;
  const b = fs.readFileSync(file);
  return (kind === 'onnx' ? sha256(b) : gitBlob(b)) === expected;
}

async function get(name, kind, expected) {
  const dest = path.join(DIR, name);
  if (verify(dest, kind, expected)) { console.log(`  ${name}: already here`); return; }
  process.stdout.write(`  ${name}: downloading… `);
  const res = await fetch(REPO + name);
  if (!res.ok) throw new Error(`${name}: HTTP ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  const ok = kind === 'onnx' ? sha256(buf) === expected : gitBlob(buf) === expected;
  if (!ok) throw new Error(`${name}: hash does not match; file not saved`);
  fs.writeFileSync(dest + '.part', buf); fs.renameSync(dest + '.part', dest);
  console.log(`${(buf.length / 1e6).toFixed(1)} MB, verified`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const want = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(FILES);
  fs.mkdirSync(DIR, { recursive: true });
  console.log('Bol offline voices (MMS-TTS, CC-BY-NC 4.0) into', DIR);
  try {
    for (const l of want) {
      const f = FILES[l]; if (!f) throw new Error(`unknown language ${l} (use en hi ta kn)`);
      await get(f.base + '.json', 'json', f.json);
      await get(f.base + '.onnx', 'onnx', f.onnx);
    }
    console.log('Done. Start the backend with: npm start   (Windows PowerShell: npm.cmd start)');
  } catch (e) { console.error('\nFailed:', e.message); process.exit(1); }
}
export { FILES };
