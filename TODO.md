# Sastra TODO

## Active Tasks

- [x] **Task 1: Add automated unit test suite (`engine/test/engine.test.js`) using `node:test`**
  - Cover `brain.js` (`resolveVoice` with Indian/US/UK accents & gender, `generateScript` for `launch`/`hackathon`/`tutorial`/`walkthrough`, `buildSrt` with custom durations, `scoreScript`, `fixScript`), `voice.js` (`normalizeSpokenText`, `wavDuration`, `mp3Duration`), and `eval.js` (`evaluateOutput` missing-dir failure).
  - Wire `"test": "node --test engine/test/*.test.js"` in root `package.json`.
- [x] **Task 2: Fix `oxlint` regex escape warnings in `engine/capture.js` and sync `release/`**
  - Clean unnecessary `\[` escapes in `engine/capture.js` and sync `release/sastra-skill-engine/engine/capture.js`.
- [x] **Task 3: Export `parseArgs` from `engine/cli.js` and add CLI flag-parsing unit tests**
  - Test boolean flags (`--yes`, `--badge`, `--emojis`, `--photos`), `--layout`, `--mode`, `--accent`, `--gender`, and positional args without executing `main()` on import.
- [x] **Task 4: Add skill & release sync verification test**
  - Verify `skill/sastra-video/SKILL.md`, `.opencode/skills/sastra-video/SKILL.md`, and `release/sastra-skill-engine/engine/` match `engine/` source files.

## Industry-Level Visuals & Output Upgrades

- [x] **Task 5: 1080p/60fps quality preset & YouTube chapter markers in `POSTING.md`**
- [x] **Task 6: Element bounding-box spotlight (`capture.js` -> `render.js`)**
- [ ] **Task 7: Visual scene cards (`terminal`, `diagram`, `stat`, `compare`), transitions & typography**
- [ ] **Task 8: Custom logo (`spec.logo`), `thumbnail.png` export & `musicTrack` auto-ducking**
