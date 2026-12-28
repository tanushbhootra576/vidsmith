# Sastra Architecture

## Overview

Sastra is a local-first, terminal-driven video creation engine, agent skill, and optional web studio.

## Directory Layout

- `engine/`: Core Node.js CLI pipeline (ESM, zero required API keys).
  - `cli.js`: Command entrypoint (`create`, `demo`, `run`, `eval`, `voices`), flag parser, and orchestrator (`buildOutputs`).
  - `brain.js`: Voice/theme/format definitions, script generation (`launch`, `hackathon`, `tutorial`, `walkthrough`, `short`), viral scoring, auto-fixer, SRT builder, and social captioning.
  - `voice.js` & `voice.ps1`: TTS synthesis (`edge-tts` with retry, Windows SAPI offline fallback, ElevenLabs) + pure-Node WAV/MP3 duration measurement.
  - `capture.js`: Playwright live-app recorder with pre-recording route warmup, element-targeted scrolling, `type`, `upload`, `click`, `waitFor`, `highlight`, and cursor/focus coordinate tracking.
  - `render.js`: Headless Chromium `<canvas>` + Web Audio compositor supporting `default` and `split` layouts, user-chosen `theme`/`frame`/`background`/`captionStyle`, and optional procedural ambient audio.
  - `edit.js`: FFmpeg binary resolution (`PATH` or `imageio-ffmpeg`) and H.264/AAC MP4 muxing.
  - `eval.js`: Automated output verifier (MP4 video/audio stream checks, `volumedetect` loudness, copy anti-slop checks, visual config checks, and `eval/frame-*.png` extraction).
- `skill/` & `.opencode/skills/`: `sastra-video` skill instructions and cross-platform installers (`install.ps1`, `install.sh`).
- `src/`: Optional React + TypeScript + Vite + Tailwind CSS v4 Web Studio UI.
- `cli-tool/`: Standalone session recorder CLI package.
- `release/`: Packaged distribution archives.

## Pipeline Data Flow

```text
spec / CLI flags
  -> brain.js (plan, scenes, score, SRT)
  -> voice.js (edge-tts / SAPI clips + exact clip durations)
  -> capture.js (route warmup + scene-synced Playwright recording + events)
  -> render.js (headless Chromium canvas + Web Audio -> video.webm + preview.png)
  -> edit.js (FFmpeg H.264/AAC -> video.mp4)
  -> eval.js (stream, loudness, copy & frame inspection -> eval.json)
```

## Architectural Rules

1. **No AI-slop defaults:** Visuals respect user-chosen `theme`, `frame`, `background`, `layout`, and `captionStyle`.
2. **Zero external test/build side effects:** Unit tests in `engine/test/` must run offline without launching browsers or network calls.
3. **Single source of truth:** Keep `engine/` and `release/sastra-skill-engine/engine/` synchronized.
