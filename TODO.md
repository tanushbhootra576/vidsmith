# Vidsmith TODO

## Active Tasks

- [x] **Task 1: Add automated unit test suite (`engine/test/engine.test.js`) using `node:test`**
  - Cover `brain.js` (`resolveVoice` with Indian/US/UK accents & gender, `generateScript` for `launch`/`hackathon`/`tutorial`/`walkthrough`, `buildSrt` with custom durations, `scoreScript`, `fixScript`), `voice.js` (`normalizeSpokenText`, `wavDuration`, `mp3Duration`), and `eval.js` (`evaluateOutput` missing-dir failure).
  - Wire `"test": "node --test engine/test/*.test.js"` in root `package.json`.
- [x] **Task 2: Fix `oxlint` regex escape warnings in `engine/capture.js` and sync `release/`**
  - Clean unnecessary `\[` escapes in `engine/capture.js` and sync `release/vidsmith-skill-engine/engine/capture.js`.
- [x] **Task 3: Export `parseArgs` from `engine/cli.js` and add CLI flag-parsing unit tests**
  - Test boolean flags (`--yes`, `--badge`, `--emojis`, `--photos`), `--layout`, `--mode`, `--accent`, `--gender`, and positional args without executing `main()` on import.
- [x] **Task 4: Add skill & release sync verification test**
  - Verify `skill/vidsmith-video/SKILL.md`, `.opencode/skills/vidsmith-video/SKILL.md`, and `release/vidsmith-skill-engine/engine/` match `engine/` source files.

## Industry-Level Visuals & Output Upgrades

- [x] **Task 5: 1080p/60fps quality preset & YouTube chapter markers in `POSTING.md`**
- [x] **Task 6: Element bounding-box spotlight (`capture.js` -> `render.js`)**
- [x] **Task 7: Visual scene cards (`terminal`, `diagram`, `stat`, `compare`), transitions & typography**
- [x] **Task 8: Custom logo (`spec.logo`), `thumbnail.png` export & `musicTrack` auto-ducking**

## Cinetic-Inspired Motion & Mastering Upgrades

- [x] **Task 9: FFmpeg `-14 LUFS` / `-1 dBTP` audio loudness mastering (`loudnorm`) in `engine/edit.js`**
- [x] **Task 10: Deterministic frame-stepped 60fps MP4 pipe (`engine/render.js` + `engine/edit.js`)**
- [x] **Task 11: Halftone wipe transitions, text-mask effect & pace audit (`engine/render.js` + `engine/eval.js`)**
- [x] **Task 12: Motion direction rules in `SKILL.md` + release sync & verification**

## Brag / OneTake / Huashu-Motion Inspired Upgrades

- [x] **Task 13: BPM beat-snapping (`snapToBeat`) & beat-locked Web Audio score (`huashu-motion` inspiration)**
- [x] **Task 14: Continuous `zoom-morph` / `pan-slide` transitions, carried motif & boundary continuity check (`onetake` inspiration)**
- [x] **Task 15: 3-direction creative pitch generator (`generateDirections` + `cli.js pitch`) (`brag` inspiration)**

## Vidsmith Advanced Platform Upgrades

- [x] **Task 16: Exact word-level caption sync (`edge-tts --write-subtitles` WebVTT cue parser)**
- [x] **Task 17: Offline neural TTS adapter (`piper` / `kokoro` fallback before SAPI)**
- [x] **Task 18: Live CLI / backend execution capture (`captureTerminalCommands`)**
- [x] **Task 19: Segment-level hash caching (`engine/cache.js` + `voice.js`)**
- [x] **Task 20: Multi-format batch export (`--all-formats`) & `--repo` auto-demo**
- [x] **Task 21: Interactive click-to-edit review mode (`vidsmith review <out-dir>`)**
