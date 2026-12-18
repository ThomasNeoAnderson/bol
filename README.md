# Bol — बोल · போல் · ಬೋಲ್

A free, offline, symbol-based AAC (talking picture board) web app for autistic
children and non-speaking users in India, in **English, Hindi, Tamil and Kannada**.
No accounts, no ads, no backend, no tracking. Everything is stored on the device.

**Live:** https://thomasneoanderson.github.io/bol/ · Testing notes: [TESTING.md](TESTING.md) · Changes: [CHANGELOG.md](CHANGELOG.md)

## What it does

- **Core board (home):** 36 core words (I, want, go, more, stop, help…) in fixed
  positions, coloured by word type (verbs green, people yellow, describing words blue…).
- **Topic boards:** needs, food, feelings, people, places, home, play, school, routines,
  personal boards, each one tap away.
- **Phrases:** 32 ready-made sentences per language, in natural word order.
- **Type:** the phone's own keyboard, with suggestions taken only from this user's own
  saved phrases and past sentences.
- **Reliable voice:** the caregiver's recording, then the phone's voice, then Bol's own
  recording of the word in the chosen language (for phones with no Hindi, Tamil or
  Kannada voice; stored for offline use), then a fallback language, then the words full
  screen. It never fails silently. Speed: Very slow, Slow, Normal, Fast.
- **For children who cannot read:** a board's name is said aloud when it is opened
  (can be turned off in Settings).
- **Data safety:** autosave, 3 automatic snapshots, one-tap restore, a draft that
  survives force-close, a one-file backup and import, and safe upgrades from older versions.
- **Caregiver mode** (PIN): add a button with a photo and recording in under 20 s, layout
  lock, sizes, themes, second-language labels, routines, voice test.

## Yes/No avatar game (in progress)

Separate from the app, for a caregiver-led game:

- [`backend/`](backend/README.md): a small local server for a laptop. Caregivers write
  questions on a web page (only yes/no questions are accepted); speech in English,
  Hindi, Tamil and Kannada is made on the computer with offline voices; the child's
  answers come back to the caregiver. Includes a talking-avatar preview.
- [`unity/com.bol.yesno`](unity/com.bol.yesno/README.md): a Unity package with the
  talking avatar (lip-sync, blink, nod/shake), Yes/No buttons and the game flow, for
  2D, 3D and VR scenes; menus build ready-made demo scenes.
- Optional **caregiver voices**: questions spoken in a parent's own voice, cloned on the
  laptop by [Mimvox](https://github.com/tarpetos/mimvox) with their permission (see `backend/README.md`).

## Run it

```bash
python3 -m http.server 8000      # then open http://localhost:8000
```

The microphone, offline mode and "install as app" need **https** or `localhost`.
GitHub Pages provides https. Pages is set to deploy from `main` / root.

**After changing any file, run `python3 tools/build_sw.py`** before committing. It
updates the offline file list and the cache version, and installed apps then show
"Update available – tap to reload".
After changing `data/vocab.json` or `data/languages.json`, also run
`python3 tools/build_audio.py` (needs eSpeak NG and ffmpeg) and then
`python3 tools/build_api.py`, before `build_sw.py`.

## API and MCP server

Bol's starter tiles and what the app does with them are also available to other
programs. See [API.md](API.md).

- **Tile data and audio** at `https://thomasneoanderson.github.io/bol/api/v1/`: JSON
  for every tile, board and language, plus MP3 audio of every tile in all 4 languages.
- **`bol.js`**, a JavaScript client for websites: build a sentence from tiles,
  autocomplete, search, speak.
- **MCP server** (`mcp/server.mjs`) for AI assistants such as Claude: the same
  operations, plus `speak`, which returns audio. See [mcp/README.md](mcp/README.md).

All three use the app's own rules (`js/core.js`), and the tests check that they give
the same sentences and suggestions as the app.

## Project layout

| Path | What it is |
|---|---|
| `index.html`, `css/style.css` | Page skeleton and styles (no animations, ≥48 px targets) |
| `js/core.js` | Rules for labels, sentences, suggestions and the speech plan; shared by the app, API and MCP server |
| `js/app.js` | Startup, board drawing, tapping, speaking, Now screen, language picker |
| `js/state.js` | Shared state; `commit()` = autosave + redraw |
| `js/store.js` | IndexedDB, snapshots, draft, persistent storage, media |
| `js/vocab.js` | Default profile, schema v2 migration, starter-word refresh |
| `js/i18n.js` | Loads languages and interface text; `t()` and `pick()` |
| `js/speech.js` | Recording → voice → built-in recording → fallback language → on-screen words |
| `js/typing.js` | Type tab and suggestion ranking |
| `js/caregiver.js` | PIN, button editor, settings, backup/import, restore |
| `js/media.js`, `js/backup.js`, `js/routines.js`, `js/ui.js` | Photos and recording, backup file, time rules, DOM helpers |
| `data/languages.json` | Languages: name in own script, speech codes, fallback |
| `data/vocab.json` | Starter boards, buttons, phrases, word types (all languages) |
| `data/ui.json` | Every interface string in every language |
| `symbols/` | ARASAAC pictograms (bundled, offline) |
| `fonts/` | Subsetted Noto Sans Devanagari/Tamil/Kannada |
| `sw.js` | Service worker (offline cache, update flow) |
| `api/v1/` | Tile API ([API.md](API.md)): generated JSON and audio, plus `ops.js` and `bol.js` (client); not used by the app itself |
| `mcp/` | MCP server for AI assistants ([mcp/README.md](mcp/README.md)) |
| `tools/` | Build (service worker, API, audio), translation review and symbol scripts |
| `tests/` | Headless browser tests and MCP tests (`cd tests && npm install && npm test`) |

## Adding or correcting a language

- **Correct translations:** run `python3 tools/export_review.py` and give
  `vocab_review.csv` to a native speaker. They fix cells and set `reviewed` to `yes`.
  Then run `python3 tools/import_review.py vocab_review.csv`, `python3 tools/build_audio.py`, `python3 tools/build_api.py` and `python3 tools/build_sw.py`.
  Existing users receive the corrections on their next start; buttons a caregiver
  edited are never overwritten.
- **Add a language:** add an entry to `data/languages.json` (code, name in its own
  script, speech codes such as `ml-IN`, fallback language, a voice-test sentence, and
  `espeakVoice`, the eSpeak NG voice used for the API audio, such as `ml`). Then
  add that language's text to `vocab.json` and `ui.json`, for example by adding a column
  to the CSV tools. No app code changes are needed. For a new script, also add a Noto
  font to `fonts/` and an `@font-face` rule.

## Symbols

Run `pip install pillow && python3 tools/fetch_symbols.py` to fetch pictograms for
buttons that lack one. To correct a bad match, pin a pictogram id in
`tools/symbol_keywords.json`, then re-run with `--all`. `symbol_review.md` lists every choice.

## Credits and licences

- **Pictograms:** Sergio Palao. Property of the Government of Aragón (Spain).
  Source: ARASAAC (https://arasaac.org). Licence: CC BY-NC-SA 4.0. Images were resized.
  Because of this licence, Bol must not be sold or used commercially.
- **API audio:** generated with eSpeak NG (https://github.com/espeak-ng/espeak-ng,
  GPL-3.0; the generated audio is not covered by the GPL).
- **Fonts:** Noto Sans Devanagari, Noto Sans Tamil and Noto Sans Kannada © The Noto
  Project Authors, SIL Open Font License 1.1 (`fonts/OFL.txt`).
- **Translations:** Tamil and Kannada are unreviewed first drafts (see `vocab_review.csv`).
