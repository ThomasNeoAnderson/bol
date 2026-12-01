import test from 'node:test';
import assert from 'node:assert/strict';
import { checkYesNo } from '../lib/yesno.mjs';

const ok = (t, l, out) => { const r = checkYesNo(t, l); assert.equal(r.ok, true, `${t} → ${JSON.stringify(r)}`); if (out) assert.equal(r.text, out); };
const no = (t, l, reason) => { const r = checkYesNo(t, l); assert.equal(r.ok, false, `${t} should be refused`); assert.equal(r.reason, reason, `${t} → ${r.reason}`); };

test('English', () => {
  ok('Do you want water?', 'en');
  ok('do you want water', 'en', 'do you want water?');
  ok('Is it time to play.', 'en', 'Is it time to play?');
  ok("Don't you like rice?", 'en');
  ok('You want water?', 'en');
  ok('Are you hungry ?', 'en');
  no('What do you want?', 'en', 'question-word');
  no('Where is mummy?', 'en', 'question-word');
  no('How are you?', 'en', 'question-word');
  no('Do you want tea or milk?', 'en', 'choice');
  no('You want water', 'en', 'not-a-question');
  no('', 'en', 'empty');
  no('   ', 'en', 'empty');
  no('क्या तुम्हें पानी चाहिए?', 'en', 'wrong-script');
});

test('Hindi', () => {
  ok('क्या तुम्हें पानी चाहिए?', 'hi');
  ok('क्या तुम्हें पानी चाहिए', 'hi', 'क्या तुम्हें पानी चाहिए?');
  ok('तुम्हें पानी चाहिए?', 'hi');
  no('तुम क्या खाओगे?', 'hi', 'question-word');        // क्या in the middle = "what"
  no('मम्मी कहाँ है?', 'hi', 'question-word');
  no('क्या तुम्हें चाय या दूध चाहिए?', 'hi', 'choice');
  no('तुम्हें पानी चाहिए', 'hi', 'not-a-question');
  no('Do you want water?', 'hi', 'wrong-script');
});

test('Tamil', () => {
  ok('உனக்கு தண்ணி வேணுமா?', 'ta');
  no('உனக்கு என்ன வேணும்?', 'ta', 'question-word');
  no('அம்மா எங்கே?', 'ta', 'question-word');
  no('டீ அல்லது பால் வேணுமா?', 'ta', 'choice');
  no('உனக்கு தண்ணி வேணுமா', 'ta', 'not-a-question');
});

test('Kannada', () => {
  ok('ನಿನಗೆ ನೀರು ಬೇಕಾ?', 'kn');
  no('ನಿನಗೆ ಏನು ಬೇಕು?', 'kn', 'question-word');
  no('ಚಹಾ ಅಥವಾ ಹಾಲು ಬೇಕಾ?', 'kn', 'choice');
  no('ನಿನಗೆ ನೀರು ಬೇಕು', 'kn', 'not-a-question');
});

test('unknown language and length', () => {
  no('Hola?', 'es', 'unknown-language');
  no('Is ' + 'a'.repeat(250) + '?', 'en', 'too-long');
});
