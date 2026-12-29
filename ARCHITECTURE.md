# Vidsmith Architecture

## Overview

Vidsmith is a local-first, terminal-driven video creation engine, agent skill, and optional web studio.

## Directory Layout

- `engine/`: Core Node.js CLI pipeline (ESM, zero required API keys).
  - `cli.js`: Command entrypoint (`create`, `demo`, `run`, `pitch`, `eval`, `voices`), flag parser, and orchestrator (`buildOutputs`).
  - `brain.js`: Voice/theme/format definitions, 3-direction pitch generator, script generation (`launch`, `hackathon`, `tutorial`, `walkthrough`, `short`), viral scoring, auto-fixer, SRT & chapter builders.
  - `voice.js` & `voice.ps1`: TTS synthesis (`edge-tts` with retry, Windows SAPI offline fallback, ElevenLabs) + pure-Node WAV/MP3 duration measurement.
  - `capture.js`: Playwright live-app recorder with pre-recording route warmup, element-targeted scrolling, `type`, `upload`, `click`, `waitFor`, `highlight`, and bounding-box spotlight tracking.
  - `render.js`: Headless Chromium `<canvas>` + Web Audio compositor supporting `default` and `split` layouts, `terminal`/`diagram`/`stat`/`compare`/`text-mask` cards, `halftone`/`zoom-morph`/`pan-slide` transitions, user-chosen `theme`/`frame`/`background`/`captionStyle`, deterministic frame-stepped export, and `-21dB` auto-ducking music.
  - `edit.js`: FFmpeg binary resolution (`PATH` or `imageio-ffmpeg`), deterministic WAV music synthesis, frame-pipe encoding, and `-14 LUFS` H.264/AAC MP4 mastering.
  - `eval.js`: Automated output verifier (MP4/WebM stream checks, loudness, silence, duration, dimensions, pace & continuity audits, copy anti-slop checks, and `eval/frame-*.png` extraction).
  - `cache.js`: SHA-256 segment cache for synthesized voice clips and VTT cues.
  - `review.js`: Local click-to-edit review studio with Range-safe video serving and background re-render API.
- `skill/` & `.opencode/skills/`: `vidsmith-video` skill instructions and cross-platform installers (`install.ps1`, `install.sh`).
- `src/`: React + TypeScript + Vite + Tailwind CSS v4 landing page and Web Studio (script, preview, browser agent, AI settings). Self-hosted fonts live in `public/fonts/`.
- `release/`: Packaged skill + engine archive source.

## Pipeline Data Flow

```text
spec / CLI flags
  -> brain.js (pitch, plan, scenes, score, SRT, chapters)
  -> voice.js (edge-tts / SAPI clips + exact clip durations)
  -> capture.js (route warmup + scene-synced Playwright recording + spotlight events)
  -> render.js (headless Chromium canvas + Web Audio -> video.webm or deterministic pipe)
  -> edit.js (FFmpeg H.264/AAC + -14 LUFS loudnorm -> video.mp4)
  -> eval.js (stream, loudness, pace, continuity, copy & frame inspection -> eval.json)
```

## Architectural Rules

1. **No AI-slop defaults:** Visuals respect user-chosen `theme`, `frame`, `background`, `layout`, and `captionStyle`.
2. **Zero external test/build side effects:** Unit tests in `engine/test/` must run offline without launching browsers or network calls.
3. **Single source of truth:** Keep `engine/` and `release/vidsmith-skill-engine/engine/` synchronized.
