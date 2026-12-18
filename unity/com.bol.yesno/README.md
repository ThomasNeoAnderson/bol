# Bol Yes/No Avatar — Unity package

A talking avatar that asks a child the yes/no questions a caregiver wrote, shows
two big **Yes / No** buttons (Bol's pictures and words, in the question's language),
nods or shakes its head at the answer, and sends the answer back to the caregiver.

- **Any modality:** the parts are independent components. The same session runs a
  2D screen game, a 3D scene, or VR. Mouths for 2D sprites / UI images
  (`BolSpriteMouth`), 3D blend shapes (`BolBlendShapeMouth`) and jaw bones
  (`BolJawMouth`); answers through any Unity UI Canvas (screen space or world space).
- **Offline speech:** questions are spoken with the voices made on the caregiver's
  computer by the Bol backend (`backend/` in this repository: English, Hindi, Tamil,
  Kannada). Lip-sync follows the loudness of the speech.
- **Keeps working without the backend:** questions, speech and pictures are saved on
  the device after the first successful load; answers given offline are queued and
  sent the next time the backend can be reached.
- **Indian scripts:** Unity's text components do not shape Devanagari, Tamil or
  Kannada correctly, so questions and Yes/No words are shown as pictures made by the
  backend (falling back to plain text, which is fine for English).

## Install

Needs Unity 2021.3 or newer (Unity 6 recommended) and the Bol backend running.

1. *Window → Package Manager → + → Add package from git URL…*:
   `https://github.com/ThomasNeoAnderson/bol.git?path=/unity/com.bol.yesno`
   (or *Add package from disk…* and pick `unity/com.bol.yesno/package.json` from a clone).
2. Start the backend: `cd backend && npm start` (Windows PowerShell: `npm.cmd start`).
3. Menu **Bol → Create 2D Demo Scene** (or **Create 3D (VR-ready) Demo Scene**) and press Play.

The demo copies the avatar pictures to `Assets/BolDemo/Avatar/`; replace them with your
own (same canvas size for every layer: body without mouth, mouth closed / half / open,
eyes closed) and the scene keeps working.

### Phones, tablets and headsets

- Start the backend with a PIN and `--lan` (see `backend/README.md`) and put the address
  it prints (e.g. `http://192.168.1.20:8787`) in **Bol Session → Server Url**.
- Unity 2022.1+ blocks plain `http://` by default: *Project Settings → Player → Other
  Settings → Allow downloads over HTTP → Always allowed*.
- **VR** (3D demo): install the XR Interaction Toolkit, replace the Main Camera with an
  XR Origin, and on the world-space Canvas replace *Graphic Raycaster* with *Tracked
  Device Graphic Raycaster*; use the toolkit's *XR UI Input Module* on the EventSystem.
  The avatar's voice is a 3D sound, so it comes from the avatar.

## Caregiver voices

If the caregiver chose a cloned voice for a question (made with Mimvox through the Bol
backend; see `backend/README.md`), the game speaks it in that voice. If that speech is not
ready yet, or Mimvox is not running, the question is spoken in Bol's voice instead. Every
answer sent back includes `voice`: the voice the child actually heard.

**Bol Session → Voice Override** speaks every question in one voice for the whole session
(a Mimvox voice id, or `bol`), e.g. to compare how a child responds to a familiar voice
and to Bol's voice. Empty = each question's own voice. Yes/No words stay in Bol's voice.

## Components

| Component | Does |
|---|---|
| `BolSession` | Runs the game: loads questions, speaks each one, waits for Yes/No, reacts, sends the answer. Settings: server URL, language filter, speech speed, child's name |
| `BolClient` | HTTP client with on-device cache and answer queue (usable without `BolSession`) |
| `BolSpeaker` | Plays speech on an AudioSource and drives a `BolMouth` from its loudness |
| `BolSpriteMouth`, `BolBlendShapeMouth`, `BolJawMouth` | Mouths for 2D, 3D blend shapes, 3D jaw bones |
| `BolAvatar` | Blinking and nod / head-shake reactions (2D or 3D) |
| `BolQuestionView`, `BolAnswerPanel` | Question picture/text and the two answer buttons (Unity UI) |
| `BolBillboard` | Keeps a flat avatar facing the camera in 3D/VR |
| `BolGame`, `BolLipSync`, `BolWav`, `BolJson` | Plain C# rules, unit-tested |

## Tests

Add `"testables": ["com.bol.yesno"]` to `Packages/manifest.json`, then *Window →
General → Test Runner → EditMode → Run All* (17 tests).

## Credits

Placeholder avatar by the project author. Yes/No pictograms: Sergio Palao, ARASAAC
(CC BY-NC-SA 4.0). Voices: Meta MMS-TTS (CC-BY-NC 4.0), run by the Bol backend.
