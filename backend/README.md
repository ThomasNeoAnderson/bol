# Bol local backend

A small server that runs on a laptop or PC, for the Bol avatar game:

- **Caregiver page** (`http://localhost:8787`): type questions for the child. Only
  questions that can be answered **yes or no** are accepted; anything else is refused
  with a reason ("What do you want?" → it has a question word; "Tea or milk?" → it
  offers a choice). Questions can be heard, reordered, deleted, and tried out the way
  the child will see them (question spoken, big Yes / No pictures). The child's
  answers are listed with how long they took.
- **Offline text to speech** in English, Hindi, Tamil and Kannada, made on this
  computer: Meta's MMS-TTS voices as ONNX files, run with the native onnxruntime-node
  (about 0.6–0.8 s per question once loaded), or the slower onnxruntime-web if the native
  one cannot be installed. The voices load when the server starts (a few seconds).
  Nothing is sent over the internet.
- **A talking avatar preview:** "Try them like the child" shows the avatar speaking each
  question (mouth moving with the speech), blinking, and nodding or shaking its head.
- **An HTTP API** that the Unity game (`unity/com.bol.yesno`) or anything else uses to get the questions,
  their speech, the Yes/No words and pictures, and to send back the answers.

## Run it

Needs Node.js 20 or newer. On Windows, if PowerShell says "running scripts is disabled",
type `npm.cmd` instead of `npm` in the commands below (same commands, no setting changed).

```
cd backend
npm install
npm run models     # once: downloads the four voices (~231 MB), checks their hashes
npm start          # caregiver page: http://localhost:8787
```

To let a phone, tablet or VR headset on the same Wi-Fi reach it, set a caregiver PIN
(so nobody else on the network can change the questions) and add `--lan`:

```
$env:BOL_PIN="1234"; npm start -- --lan        # Windows PowerShell
BOL_PIN=1234 npm start -- --lan                # macOS / Linux
```

It prints the address to use, e.g. `http://192.168.1.20:8787`.

## API

All responses allow any origin (CORS). Write requests need the header `X-Bol-Pin`
when a PIN is set.

| Request | Answer |
|---|---|
| `GET /api/health` | `{ok, version, runtime: "native"|"wasm", voices: {en: "mms"|"espeak"|"no-voice", …}, questions, pinRequired}` |
| `GET /api/languages` | `[{code, name, englishName}]` for `en`, `hi`, `ta`, `kn` |
| `POST /api/check` `{text, lang}` | `{ok: true, text}` (cleaned, ends with "?") or `{ok: false, reason, message}` |
| `GET /api/questions[?lang=hi]` | `[{id, text, lang, createdAt, audio}]` in game order |
| `POST /api/questions` `{text, lang}` 🔒 | `201` the question, or `422 {error: reason, message}` if it is not a yes/no question |
| `GET /api/questions/{id}` | one question |
| `PUT /api/questions/{id}` `{text?, lang?}` 🔒 | edited question (checked again) |
| `POST /api/questions/{id}/move` `{to}` 🔒 | new order of ids |
| `DELETE /api/questions/{id}` 🔒 | `{deleted}` |
| `GET /api/questions/{id}/audio[?speed=0.5…2]` | `audio/wav` (16 kHz mono); header `X-Bol-Engine` |
| `GET /api/options?lang=ta` | `{yes: {text, symbol, audio}, no: {…}}`: Bol's own Yes/No words and pictures |
| `GET /api/options/{yes|no}/audio?lang=ta` | `audio/wav` of the word |
| `POST /api/answers` `{questionId, answer: "yes"|"no", ms?, child?}` | `201` the stored answer |
| `GET /api/answers[?limit=100]` | newest first: `{questionId, question, lang, answer, at, ms, child}` |
| `DELETE /api/answers` 🔒 | clears them |
| `POST /api/speak` `{text, lang, speed?}` | `audio/wav` of any short text (≤300 characters) |
| `PUT /api/questions/{id}/image` (PNG body) 🔒 | stores a picture of the question's text (the caregiver page makes it automatically); dropped when the text is edited |
| `GET /api/questions/{id}/image` | that picture (`image/png`) |
| `GET /avatar/{body,mouth_closed,mouth_half,mouth_open,eyes_closed}.png` | the avatar's layers (same files as the Unity package) |
| `GET /labels/{lang}-{yes|no}.png`, `/labels/symbol-{yes|no}.png` | Yes/No words and pictures as PNG |

Options (`GET /api/options`) also give `textImage` (the word as a picture) and `picture`
(the symbol as PNG): Unity and many other engines cannot read WebP or draw Hindi, Tamil
and Kannada text correctly, so the game shows these pictures instead. They are made with
`tools/make-labels.mjs` (headless Chromium, Bol's fonts); question pictures are made the
same way by the caregiver page (`public/text-image.js`).

Refusal reasons: `empty`, `too-long`, `unknown-language`, `wrong-script` (e.g. English
letters with Hindi chosen; the voice cannot read them), `question-word`, `choice`,
`not-a-question`.

### For the game (Unity)

1. `GET /api/questions` once at the start.
2. For each question: play `audio` (`UnityWebRequestMultimedia.GetAudioClip(url, AudioType.WAV)`),
   show `GET /api/options?lang=…` (Yes/No text + picture), and replay the question on request.
3. When the child taps: `POST /api/answers` with the time taken in `ms`.

Speech is made when a question is added and then kept in a cache, so the game does
not wait for it.

## How the yes/no check works

`lib/yesno.mjs` uses rules, not a language model, so it is predictable and explains
itself. A question must end in "?" (in English and Hindi it may instead start like a
yes/no question, "Do you…", "क्या…", and the "?" is added), must not contain a question
word (what/where/…, कौन/कहाँ/…, என்ன/எங்கே/…, ಏನು/ಎಲ್ಲಿ/…; in Hindi, क्या anywhere but
the start means "what"), must not offer a choice (or / या / அல்லது / ಅಥವಾ), and must be
written in the chosen language's script. It errs on the side of refusing; unusual
phrasings may be refused, and the message says how to rephrase.

## Voices and licences

`npm run models` downloads int8 ONNX exports of Meta's MMS-TTS (`eng`, `hin`, `tam`,
`kan`, about 58 MB each) from a pinned revision of
`huggingface.co/aryanmaurya283/mms-tts-indic-onnx`, and checks each file against the
hash published there before saving it. That repository is a third-party conversion;
the hashes guarantee the files are the ones published, not who made them.
The MMS weights are **CC-BY-NC 4.0: non-commercial use only**. If a voice is missing,
eSpeak NG is used when installed; otherwise that language returns `503 no-voice`.

## Tests

```
npm test      # 15 tests; uses a tiny fake voice model, so no download is needed
```
