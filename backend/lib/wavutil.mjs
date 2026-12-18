// wavutil.mjs — turn any common WAV into 16-bit mono PCM.
//
// The game (Unity, BolWav) and the browser preview read 16-bit PCM WAV. Voice-cloning
// engines such as Mimvox may answer with 32-bit float, 24-bit or stereo WAV, so their
// speech is converted here before it is cached and served.

/** Parse a RIFF/WAVE buffer. Returns {format, channels, rate, bits, data} or throws. */
export function parseWav(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 12 || buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WAVE')
    throw Object.assign(new Error('not a WAV file'), { code: 'bad-wav' });
  let fmt = null, data = null, pos = 12;
  while (pos + 8 <= buf.length) {
    const id = buf.toString('ascii', pos, pos + 4);
    let size = buf.readUInt32LE(pos + 4);
    const body = pos + 8;
    if (id === 'data' && (size === 0 || size === 0xffffffff || body + size > buf.length)) size = buf.length - body;   // streamed WAVs
    if (id === 'fmt ') {
      let format = buf.readUInt16LE(body);
      const channels = buf.readUInt16LE(body + 2), rate = buf.readUInt32LE(body + 4), bits = buf.readUInt16LE(body + 14);
      if (format === 0xfffe && size >= 26) format = buf.readUInt16LE(body + 24);   // WAVE_FORMAT_EXTENSIBLE: sub-format
      fmt = { format, channels, rate, bits };
    } else if (id === 'data') {
      data = buf.subarray(body, body + size);
      if (fmt) break;
    }
    pos = body + size + (size & 1);
  }
  if (!fmt) throw Object.assign(new Error('WAV has no format chunk'), { code: 'bad-wav' });
  if (!data) throw Object.assign(new Error('WAV has no data'), { code: 'bad-wav' });
  return { ...fmt, data };
}

/** Samples of one frame position, averaged over channels, in -1..1. */
function reader(w) {
  const { format, bits, channels } = w;
  const bytes = bits / 8;
  let one;
  if (format === 1 && bits === 16) one = (b, o) => b.readInt16LE(o) / 32768;
  else if (format === 1 && bits === 24) one = (b, o) => b.readIntLE(o, 3) / 8388608;
  else if (format === 1 && bits === 32) one = (b, o) => b.readInt32LE(o) / 2147483648;
  else if (format === 1 && bits === 8) one = (b, o) => (b[o] - 128) / 128;
  else if (format === 3 && bits === 32) one = (b, o) => b.readFloatLE(o);
  else if (format === 3 && bits === 64) one = (b, o) => b.readDoubleLE(o);
  else throw Object.assign(new Error(`unsupported WAV (format ${format}, ${bits} bits)`), { code: 'bad-wav' });
  const frame = bytes * channels;
  return { frames: Math.floor(w.data.length / frame), at: i => {
    let s = 0;
    for (let c = 0; c < channels; c++) s += one(w.data, i * frame + c * bytes);
    return s / channels;
  } };
}

/** Any PCM/float WAV -> 16-bit mono PCM WAV at the same sample rate. */
export function toPcm16Mono(buf) {
  const w = parseWav(buf);
  if (w.format === 1 && w.bits === 16 && w.channels === 1) return buf;      // already right
  const r = reader(w);
  const out = Buffer.alloc(44 + r.frames * 2);
  out.write('RIFF', 0); out.writeUInt32LE(36 + r.frames * 2, 4); out.write('WAVE', 8);
  out.write('fmt ', 12); out.writeUInt32LE(16, 16); out.writeUInt16LE(1, 20); out.writeUInt16LE(1, 22);
  out.writeUInt32LE(w.rate, 24); out.writeUInt32LE(w.rate * 2, 28); out.writeUInt16LE(2, 32); out.writeUInt16LE(16, 34);
  out.write('data', 36); out.writeUInt32LE(r.frames * 2, 40);
  for (let i = 0; i < r.frames; i++) out.writeInt16LE(Math.round(Math.max(-1, Math.min(1, r.at(i))) * 32767), 44 + i * 2);
  return out;
}

/** Length in seconds of a 16-bit mono WAV made by toPcm16Mono (or by tts.mjs). */
export function seconds(buf) {
  const w = parseWav(buf);
  return w.data.length / (w.bits / 8) / w.channels / w.rate;
}
