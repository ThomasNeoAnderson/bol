// store.mjs — questions and answers in one JSON file, written atomically
// (write to a temporary file, then rename) so a crash never leaves half a file.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export function createStore(file) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  let data = { questions: [], answers: [], consents: {} };
  if (fs.existsSync(file)) {
    try { data = { ...data, ...JSON.parse(fs.readFileSync(file, 'utf8')) }; }
    catch (e) {
      // Keep the unreadable file for inspection; start empty rather than crash.
      fs.renameSync(file, file + '.broken-' + Date.now());
    }
  }
  const save = () => {
    const tmp = file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(data, null, 1));
    fs.renameSync(tmp, file);
  };
  const id = () => crypto.randomBytes(6).toString('hex');
  return {
    questions: (lang) => data.questions.filter(q => !lang || q.lang === lang),
    question: (qid) => data.questions.find(q => q.id === qid) || null,
    addQuestion(text, lang, voice = null) {
      const q = { id: id(), text, lang, createdAt: new Date().toISOString() };
      if (voice && voice !== 'bol') q.voice = voice;
      data.questions.push(q); save(); return q;
    },
    updateQuestion(qid, fields) {
      const q = data.questions.find(x => x.id === qid); if (!q) return null;
      Object.assign(q, fields, { updatedAt: new Date().toISOString() });
      if (!q.voice || q.voice === 'bol') delete q.voice;
      save(); return q;
    },
    moveQuestion(qid, to) {
      const i = data.questions.findIndex(x => x.id === qid); if (i < 0) return false;
      const [q] = data.questions.splice(i, 1);
      data.questions.splice(Math.max(0, Math.min(to, data.questions.length)), 0, q); save(); return true;
    },
    deleteQuestion(qid) {
      const n = data.questions.length;
      data.questions = data.questions.filter(q => q.id !== qid);
      if (data.questions.length !== n) { save(); return true; } return false;
    },
    addAnswer(q, answer, extra = {}) {
      const a = { id: id(), questionId: q.id, question: q.text, lang: q.lang, answer, at: new Date().toISOString(), ...extra };
      data.answers.unshift(a); data.answers = data.answers.slice(0, 1000); save(); return a;
    },
    answers: (limit = 100) => data.answers.slice(0, limit),
    clearAnswers() { data.answers = []; save(); },
    // Permission to speak in a cloned voice: {voiceId: {name, by, at}}
    consent: (voice) => data.consents[voice] || null,
    consents: () => ({ ...data.consents }),
    setConsent(voice, info) { data.consents[voice] = { ...info, at: new Date().toISOString() }; save(); return data.consents[voice]; },
    removeConsent(voice) {
      delete data.consents[voice];
      let n = 0;
      for (const q of data.questions) if (q.voice === voice) { delete q.voice; n++; }   // back to Bol's voice
      save(); return n;
    },
  };
}
