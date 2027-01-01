# Vidsmith Architecture

## Overview

Vidsmith is a local-first, terminal-driven, self-improving video creation engine, agent skill, and product page.

## Directory Layout

- `engine/`: Core Node.js CLI pipeline (ESM, zero required API keys).
  - `cli.js`: Command entrypoint (`create`, `page`, `demo`, `run`, `pitch`, `eval`, `critique`, `refine`, `learn`, `review`, `voices`), flag parser, and orchestrator (`buildOutputs`). Includes webpage-first auto-preparation, brand/URL extraction, design-gene selection, auto-refine, learning-ledger recording, and per-mode voice pacing.
  - `brain.js`: Voice/theme/format definitions, 3-direction pitch generator, typed script/template generation (`launch`, `feature`, `hackathon`, `walkthrough`, `tutorial`, `short`, `webpage`), storyboard options/scoring, evidence validation, viral scoring, auto-fixer, SRT & chapter builders.
  - `page.js`: Webpage-first pipeline. Generates a responsive landing page from the resolved direction or loads an existing URL/HTML/repo, captures each section at the target aspect ratio with Playwright (`page-shots/section-*.png`), extracts palette/fonts/brand, and builds a `page-hero`/`page-scroll`/`page-zoom`/`page-pan` storyboard narrated from the page's own copy. Writes `page/index.html`, `page.json`, and `page-shots/`.
  - `direction.js`: Ten complete creative directions (`ink-editorial`, `brutal-poster`, `midnight-terminal`, `swiss-modern`, `neon-dusk`, `warm-zine`, `deep-blueprint`, `solar-cinema`, `mono-noir`, `cobalt-pop`) bundling palette, typography, card/frame language, backdrop, captions, transition, music style, tempo, and default voice; deterministic per-idea resolution with `--vibe` / `--seed` overrides and ledger-informed auto selection.
  - `genes.js`: Per-direction coherent design-gene pools (stage grammar, card style, title alignment/decoration, backdrop, caption style, transition, layout, motion pace, tempo shift) with seeded variant enumeration and ledger-driven suggestion that avoids repeating the last variant for the same idea.
  - `learn.js`: Persistent learning ledger (`~/.vidsmith/learning.json`, overridable/disableable). Scores eval + critique outcomes per direction/variant/mode, computes smoothed arm rewards with exploration bonuses and failure penalties, and records idea-level variant/direction memory.
  - `motion.js` & `critique.js`: Motion presets (`off`, `calm`, `smooth`, `steady`, `snappy`, `hype`, `wild`), deterministic reveal timing, shared easing curves, and transition-cap enforcement, plus the strict-editor critique pass that flags static holds, repeated shots, weak evidence, em-dash copy, and missing product footage, with safe auto-fixes and an iterating refine loop that re-renders and re-reviews.
  - `types/`: Typed template definitions and validators for each storytelling mode, including `webpage`.
  - `voice.js` & `voice.ps1`: TTS synthesis (`edge-tts` with retry, Windows SAPI offline fallback, ElevenLabs), lead/tail silence trimming, long sentence-pause tightening with VTT cue remapping, and pure-Node WAV/MP3 duration measurement.
  - `capture.js`: Playwright live-app recorder with pre-recording route warmup, element-targeted scrolling, `type`, `upload`, `click`, `waitFor`, `highlight`, and bounding-box spotlight tracking.
  - `render.js`: Headless Chromium `<canvas>` + Web Audio compositor driven by the resolved creative direction: `default` and `split` layouts, `terminal`/`diagram`/`stat`/`compare`/`text-mask` cards in multiple card styles, full-bleed webpage section shots with scroll/zoom/pan motion, wrapped multi-line captions, typography-aware titles, backdrop treatments, caption styles, frame overlays, thirteen scene transition styles, motion presets with continuous camera path and smooth beat pulse, atmosphere controls (grain, vignette, particles), accent color override, text watermark, and native frame-stepped export at 12–60 fps with music ducking. Explicit per-spec `theme`/`frame`/`background`/`layout`/`captionStyle`/`transition`/`motion`/`color`/`grain`/`vignette`/`watermark` overrides win over direction defaults.
  - `edit.js`: FFmpeg binary resolution (`PATH` or `imageio-ffmpeg`), seeded deterministic WAV synthesis in nine music styles (`ambient`, `beat`, `lofi`, `pulse`, `cinematic`, `chiptune`, `uplift`, `synthwave`, `acoustic`), frame-pipe encoding with configurable music/SFX volume or muted SFX, and `-14 LUFS` H.264/AAC MP4 mastering.
  - `eval.js`: Automated output verifier (MP4/WebM stream checks, loudness, silence, duration, dimensions, pace & continuity audits, copy anti-slop checks, and `eval/frame-*.png` extraction).
  - `cache.js`: SHA-256 segment cache for synthesized voice clips and VTT cues.
  - `review.js`: Local click-to-edit review timeline with Range-safe video serving and background re-render API.
- `skill/` & `.opencode/skills/`: `vidsmith-video` skill instructions and cross-platform installers (`install.ps1`, `install.sh`).
- `site/`: React + TypeScript + Vite + Tailwind CSS v4 product/landing page (the only web surface). Self-hosted fonts and demo media live in `site/public/`.
- `examples/`: Copy-ready specs, including `vidsmith-demo.json` for the README/landing-page demo and `product-launch.json` for a square launch promo.
- `docs/`: This architecture guide and other long-form documentation. Root-level OSS files (`README.md`, `CONTRIBUTING.md`, `SECURITY.md`, `CODE_OF_CONDUCT.md`, `CHANGELOG.md`, `LICENSE`) stay at the repository root.
- `scripts/`: Repository maintenance scripts, including `sync-release.mjs` (`npm run sync`).
- `release/`: Packaged skill + engine archive source, mirrored from `engine/` and `skill/`.

## Pipeline Data Flow

```text
spec / CLI flags / --url / --html / page
  -> direction.js + learn.js (vibe -> ledger-ranked direction + design genes/variant)
  -> page.js (build or load webpage -> section screenshots + page metadata + page-copy storyboard)
  -> brain.js (pitch, plan, scenes, storyboard evidence, score, SRT, chapters)
  -> voice.js (edge-tts / SAPI clips + pause-tightened clips, remapped cues, exact durations)
  -> capture.js (route warmup + scene-synced Playwright recording + spotlight events)
  -> render.js (headless Chromium canvas + Web Audio -> video.webm or deterministic pipe)
  -> edit.js (FFmpeg H.264/AAC + -14 LUFS loudnorm -> video.mp4)
  -> eval.js (stream, loudness, pace, continuity, copy & frame inspection -> eval.json)
  -> critique.js (strict editor review -> auto-fix storyboard -> re-render -> re-evaluate, loops)
  -> learn.js (score eval + critique -> record direction/variant/mode outcome + idea memory)
```

## Architectural Rules

1. **Distinct outputs, no AI-slop defaults:** Every idea resolves a creative direction so looks, motion, music, and voice vary; explicit user choices for `theme`, `frame`, `background`, `layout`, `captionStyle`, `transition`, `motion`, `color`, `grain`, `vignette`, `watermark`, `music`, audio mix, `fps`, or `voice` always win.
2. **Zero external test/build side effects:** Unit tests in `engine/test/` must run offline without launching browsers or network calls.
3. **Single source of truth:** Keep `engine/` and `release/vidsmith-skill-engine/engine/` synchronized, and keep the three copies of `SKILL.md` identical. Run `npm run sync` after editing engine or skill files.
