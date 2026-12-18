# Changelog

## Caregiver voices — 18 December 2026
Questions in the yes/no game can be spoken in a caregiver's own cloned voice, made on the
caregiver's computer by Mimvox (a separate app, installed by the caregiver; Bol talks to
its local HTTP API).
- Backend 0.2.0: `/api/voices` (lists Mimvox voices), permission records required before
  a voice is used, background speech generation with a per-voice cache, `?voice=` on
  question audio with an immediate `503 voice-not-ready` so the game never waits,
  Mimvox's WAV converted to 16-bit mono, answers record the voice heard, withdrawing
  permission deletes the voice's speech. Caregiver page: *Caregiver voices* section,
  *Voice* menu, readiness shown per question, *Voice heard* column. 7 new tests with a
  fake Mimvox server (22 in total).
- Unity package 0.2.0: plays each question's voice with fallback to Bol's voice, records
  the voice heard, optional session-wide Voice Override for comparing voices.
- Not yet tried with a real Mimvox install: tests use a stand-in that follows its
  documented API.

## Yes/No avatar game — 3 December 2026
From the SOP brief: a Unity package for Bol, local text to speech, a caregiver backend
that only takes yes/no questions, and a simple avatar that speaks the questions and
shows Yes/No.
- `backend/`: Node server for a laptop. Caregiver page; rule-based yes/no check for 4
  languages; offline MMS-TTS voices (downloaded and hash-checked by `npm run models`,
  native onnxruntime, about 0.6–0.8 s per question); HTTP API for questions, speech,
  Yes/No words and pictures, and answers; talking-avatar preview; pictures of question
  text with correct Indian-script shaping for engines that cannot draw it.
- `unity/com.bol.yesno`: Unity package (2021.3+). Game flow, offline cache and answer
  queue, lip-sync, 2D and 3D mouths, blink and nod/shake, UI views, menus that build 2D
  and 3D (VR-ready) demo scenes, 15 EditMode tests. Not yet run inside Unity: the code
  was type-checked against stand-ins for the Unity API and its logic tests run with Mono.
- Placeholder avatar made from the project's mascot drawing (body, three mouths, blink).

## 2.4 — 2 December 2026
Rest of the special educator's feedback: words should be said in languages other than
English, speech speed should be adjustable, and students with limited reading need
things spoken rather than written.
- **Words now speak in the chosen language even when the device has no voice for it.**
  Many phones and PCs have no Hindi, Tamil or Kannada voice (the test PC had only
  English), so Bol used to say the English word. It now plays its own recording of the
  word (the eSpeak clips from the API) instead, word by word, keeping the sentence order.
  A recording is used only if it says the button's current words, so an edited button
  never plays the old word. The recordings for the chosen language (about 1.8 MB) are
  stored in the background for offline use. The phone's voice is still used wherever it
  exists. Typed words have no recording and behave as before.
- **Speed:** new *Very slow* option; the speed setting now also slows the recordings.
- **Board names are said aloud** when a child opens a board (Core, Food, Feelings…),
  for children who cannot read the tab names. On by default; Settings can turn it off.
- Audio API: 68 new files `audio/{lang}/cat-{id}.mp3`, one per board name and language.
- Tests: 5 new and 3 updated browser tests (32 in total), including a check
  that a mismatched recording is never played (verified by breaking the rule on purpose).

## 2.3 — 2 December 2026
Feedback from a special educator: many pictures were hard to understand, for her and
for students with intellectual disabilities.
- 26 pictures replaced (30 buttons) with clearer ARASAAC pictograms, chosen in a
  side-by-side review. Some were wrong, not just unclear: *park* showed a car park,
  *read* a grandmother telling a story, *rice* a rice plant, *down* a pool ladder,
  *more* a pile of bricks. *angry*, *scared* and *excited* now show the whole body.
  Choices are pinned in `tools/symbol_keywords.json`; see `symbol_review.md`.
- Pictures now fill their buttons, and rows grow into spare screen height. A row is
  never shorter than the chosen button size, so this never adds scrolling. The gain is
  large on an upright tablet (62 → 84 px) and small on phones and laptops, where the
  core board already scrolls; the Button size setting is the way to go bigger there.
- Still abstract, with nothing better in ARASAAC: *this/that/here/in/on*, *mine*,
  *don't want*, *where*, *my turn*, *finished*. *roti* and *idli* have no pictogram
  (emoji kept); caregiver photos are the best fix for these and for family members.

## 2.2 — 17 November 2026
Feedback: the API should cover the app's functionality (speech synthesis, sentence
construction from tiles, autocomplete), and Bol should have an MCP server.
- New: **audio API**. Every tile, alternative and ready-made sentence spoken in all 4
  languages (792 MP3 files at `api/v1/audio/{lang}/{id}.mp3`), made with the
  open-source eSpeak NG engine by `tools/build_audio.py`, which only re-speaks changed
  words. Tiles have new `audio` and `alternativeAudio` fields; existing fields are unchanged.
- New: **`api/v1/bol.js`**, a JavaScript client: `buildSentence`, `autocomplete`,
  `searchTiles`, `speak`. GitHub Pages cannot run code, so these run on the caller's side.
- New: **MCP server** (`mcp/server.mjs`, no dependencies) with 8 tools:
  `list_languages`, `list_categories`, `get_category`, `get_tile`, `search_tiles`,
  `build_sentence`, `autocomplete`, `speak` (returns audio). See mcp/README.md.
- The rules for sentences, suggestions and the speech plan moved into `js/core.js`,
  which the app, `bol.js` and the MCP server all use. The app behaves as before (all
  earlier tests pass).
- Tests: 3 new browser tests (28 in total), including one that checks the API gives
  the same sentence and suggestions as the app, and 12 MCP tests (`tests/mcp.mjs`).

## 2.1 — 28 October 2026
- New: a read-only tile API on GitHub Pages at
  https://thomasneoanderson.github.io/bol/api/v1/ (see API.md). It covers all 169
  starter tiles and 15 categories, in four languages, with word types, colours, symbol
  URLs and review status. It is generated from data/vocab.json by tools/build_api.py,
  and a new test (25 in total) fails if it goes out of date. The app itself is
  unchanged.

## 2.0.1 — 28 October 2026
- Fixed: phones with version 1 installed stayed on version 1. Version 1 cannot show the
  update banner, and the new version waited until every Bol window was closed. When it
  finds a version 1 install, the new version now takes over immediately and reloads open
  windows once. The unfinished sentence is kept. Normal updates still wait for "tap to reload".

## 2.0 — 28 October 2026

Upgrade aimed at the biggest gaps found when comparing Bol with Avaz: missing core
words, only two languages, emoji placeholders, and no typing. Existing v1 data is
upgraded automatically (a snapshot of the old version is taken first).

### Phase 1: core vocabulary and layout
- Fixed **Core** home board with 36 core words in permanent positions.
- Topic boards (needs, food, feelings, people, places, home, play, school…) one tap away;
  Core is always the first tab.
- **Phrases** tab: 32 ready-made whole sentences per language.
- Buttons coloured by **word type** (Modified Fitzgerald Key: verbs green, people yellow,
  describing words blue, nouns orange, social pink, questions purple, little words grey),
  switchable to category colours or none.
- Vocabulary, interface text and languages moved to `data/*.json`.
- Profile schema v2 with a migration from v1 that keeps custom buttons, photos,
  recordings, phrases, routines, settings and caregiver edits.
- "Update available – tap to reload" banner; the service-worker cache version is now
  generated from file hashes (`tools/build_sw.py`).
- Fixed: button colours never applied in v1 (CSS variables were set incorrectly).
- Fixed: a first install no longer reloads the page by itself.

### Phase 2: Tamil and Kannada
- Tamil and Kannada added (Hindi and English kept): all vocabulary, phrases and
  interface text, in everyday spoken forms, marked unreviewed.
- `vocab_review.csv` plus `tools/export_review.py` / `tools/import_review.py` for native-speaker review.
- First-run language screen; language names shown in their own scripts.
- Optional smaller second-language label under each button.
- Test voice reports each language separately, with Android install steps.
- Bundled, subsetted Noto Sans Devanagari, Tamil and Kannada fonts (SIL OFL), cached offline.

### Phase 3: real symbols
- 134 ARASAAC pictograms bundled in `symbols/` (no internet needed at run time);
  emoji kept as a fallback and where no good match exists.
- Every match checked; `symbol_review.md` lists each button and its picture.
- ARASAAC attribution (CC BY-NC-SA 4.0) in About & credits and README.

### Phase 4: typing
- **Type** tab using the phone's own keyboard, with suggestions from the user's own saved
  phrases and past sentences (prefix/substring matching, ranked by frequency and recency).
- Typing history is stored locally and can be cleared by the caregiver.

### Tests
- Headless browser test suite in `tests/` (24 tests).

## 1.0 — 27 October 2026
- First prototype: Hindi/English symbol board, sentence bar, recordings with
  speech fallback, IndexedDB autosave and snapshots, add-a-button, My phrases, Recent,
  routine-based Now screen, caregiver PIN and settings, one-file backup/import, offline PWA.
