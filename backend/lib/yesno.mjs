// yesno.mjs — decides whether a caregiver's text is a yes/no question.
//
// The game can only offer the child two answers, Yes and No, so a question like
// "What do you want?" or "Tea or milk?" cannot be answered and is refused, with
// a reason the caregiver can act on. Rules, per language:
//   - it must be a question: ends with "?" — or, in English and Hindi, starts
//     the way a yes/no question starts ("Do…", "Is…", "क्या…"), in which case
//     the "?" is added;
//   - it must not contain a question word (what, where, कौन, என்ன, ಏನು …);
//   - it must not offer a choice ("or", "या", "அல்லது", "ಅಥವಾ");
//   - it must be written in the chosen language's script, because the voice
//     for that language can only read that script.
// These are rules, not a language model: they are predictable and explainable,
// and they err on the side of refusing. Unusual phrasings may be refused
// wrongly; the reason tells the caregiver how to rephrase.

const RULES = {
  en: {
    script: /[a-z]/i,
    starters: ['is', 'are', 'am', 'was', 'were', 'do', 'does', 'did', 'can', 'could', 'will', 'would',
      'shall', 'should', 'may', 'might', 'must', 'have', 'has', 'had', "isn't", "aren't", "wasn't",
      "weren't", "don't", "doesn't", "didn't", "can't", "couldn't", "won't", "wouldn't", "shouldn't",
      "haven't", "hasn't", "hadn't"],
    whWords: ['what', 'where', 'when', 'why', 'who', 'whom', 'whose', 'which', 'how'],
    orWords: ['or'],
  },
  hi: {
    script: /[ऀ-ॿ]/,
    starters: ['क्या'],
    // क्या at the start asks yes/no; anywhere else it means "what".
    whWords: ['कौन', 'कौनसा', 'कौनसी', 'कौनसे', 'कहाँ', 'कहां', 'कब', 'क्यों', 'कैसे', 'कैसा', 'कैसी',
      'कितना', 'कितनी', 'कितने', 'किसका', 'किसकी', 'किसके', 'किसको', 'किसे', 'किस', 'किधर'],
    whMidOnly: ['क्या'],
    orWords: ['या', 'अथवा'],
  },
  ta: {
    script: /[஀-௿]/,
    starters: [],
    whWords: ['என்ன', 'எங்கே', 'எங்க', 'எப்போ', 'எப்போது', 'எப்ப', 'ஏன்', 'யார்', 'யாரு', 'எப்படி',
      'எது', 'எந்த', 'எவ்வளவு', 'எத்தனை', 'எதுக்கு', 'எதற்கு', 'யாருடைய', 'யாரோட'],
    orWords: ['அல்லது'],
  },
  kn: {
    script: /[ಀ-೿]/,
    starters: [],
    whWords: ['ಏನು', 'ಎಲ್ಲಿ', 'ಯಾವಾಗ', 'ಏಕೆ', 'ಯಾಕೆ', 'ಯಾರು', 'ಹೇಗೆ', 'ಯಾವುದು', 'ಯಾವ', 'ಎಷ್ಟು',
      'ಯಾರದು', 'ಯಾರ', 'ಏತಕ್ಕೆ'],
    orWords: ['ಅಥವಾ'],
  },
};

export const LANGS = Object.keys(RULES);

const words = s => s.toLocaleLowerCase().split(/[\s,.!?;:"“”'‘’()।]+/u).filter(Boolean);
// Words may carry Tamil/Kannada suffixes (என்னது, ಏನಾದರೂ is not a question
// word, so match whole words, and also question word + common suffix).
const hasWord = (ws, list) => ws.find(w => list.includes(w));

/**
 * Check a caregiver's question.
 * @returns {{ok: true, text: string} | {ok: false, reason: string, detail?: string}}
 *   text is the cleaned question (single spaces, NFC, ends with "?").
 *   reason: 'empty' | 'too-long' | 'unknown-language' | 'wrong-script' |
 *           'question-word' | 'choice' | 'not-a-question'
 */
export function checkYesNo(input, lang) {
  const r = RULES[lang];
  if (!r) return { ok: false, reason: 'unknown-language', detail: lang };
  let text = String(input || '').normalize('NFC').replace(/\s+/g, ' ').trim();
  if (!text) return { ok: false, reason: 'empty' };
  if (text.length > 200) return { ok: false, reason: 'too-long' };
  // The voice for a language only reads its own script (digits and punctuation aside).
  const letters = [...text].filter(c => /\p{L}/u.test(c));
  const foreign = letters.filter(c => !r.script.test(c) && !/\p{M}/u.test(c));
  if (!letters.length || foreign.length > 0) return { ok: false, reason: 'wrong-script', detail: foreign.slice(0, 5).join('') };

  const ws = words(text);
  const wh = hasWord(ws, r.whWords) || (r.whMidOnly ? hasWord(ws.slice(1), r.whMidOnly) : null);
  if (wh) return { ok: false, reason: 'question-word', detail: wh };
  const or = hasWord(ws, r.orWords);
  if (or) return { ok: false, reason: 'choice', detail: or };

  const asks = /[?？]\s*$/.test(text);
  const starts = r.starters.includes(ws[0]);
  if (!asks && !starts) return { ok: false, reason: 'not-a-question' };
  if (!asks) text = text.replace(/[.!।]*$/, '') + '?';
  return { ok: true, text };
}

/** Short English explanations for the caregiver page and API errors. */
export const REASONS = {
  'empty': 'Type a question.',
  'too-long': 'Keep the question short (under 200 characters).',
  'unknown-language': 'Choose English, Hindi, Tamil or Kannada.',
  'wrong-script': 'Write the question in the chosen language\'s own script; the voice cannot read other letters.',
  'question-word': 'This asks for something other than yes or no (it has a question word). Ask so the answer is yes or no, e.g. "Do you want water?"',
  'choice': 'This offers a choice ("or"). Ask about one thing at a time, e.g. "Do you want tea?"',
  'not-a-question': 'This is not a question. End it with "?" or start it like a question ("Do you…", "क्या…").',
};
