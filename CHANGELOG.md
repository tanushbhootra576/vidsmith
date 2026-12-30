# Changelog

All notable changes to Vidsmith are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and versions follow [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Added

- Creative directions (`engine/direction.js`): ten complete visual and audio identities (`ink-editorial`, `brutal-poster`, `midnight-terminal`, `swiss-modern`, `neon-dusk`, `warm-zine`, `deep-blueprint`, `solar-cinema`, `mono-noir`, `cobalt-pop`) resolved per idea with `--vibe auto|<id>|random` and `--seed`.
- Each direction bundles a palette, display/body/mono typography, title decoration, card style, frame, backdrop, caption style, transition, music style, tempo, and default voice.
- New renderer styles: typography-aware titles and cards, ten backdrop treatments (`paper`, `stripes`, `dots`, `scanlines`, `blueprint`, `gradient-mesh`, `vignette`, `sunburst`, `blocks`, and existing solids/gradients), six caption treatments (`clean`, `minimal`, `boxed`, `neon`, `bold`, `off`), frame overlays (`cinema`, `brutal`, `print`, `terminal`, plus existing), and scene transitions (`halftone`, `flash`, `zoom-morph`, `wipe`, `pan-slide`, `shutter`, `iris`, `glitch`).
- Seeded procedural music styles (`ambient`, `beat`, `lofi`, `pulse`, `cinematic`, `chiptune`, `uplift`) sharing key, progression, and timbre variation between the deterministic MP4 renderer and Web Audio preview.
- CLI overrides `--theme`, `--frame`, `--background`/`--bg`, `--layout`, and `--captionStyle`/`--captions`; unresolved spec fields follow the chosen vibe and are recorded in `project.json`.
- Webpage-first pipeline (`engine/page.js`, `cli.js page`): build a responsive landing page from an idea or capture an existing URL/HTML/repo, screenshot every section at the output aspect ratio (`page-shots/`), write `page.json`, and render a video narrated from the page's own copy. Supports `--url`, `--html`, `--page`, `--repo`, `--idea`, `--cmd`, `pageUrl`/`html` spec fields, and `mode: "webpage"`.
- Full-bleed page-shot scenes in the renderer (`page-hero`, `page-scroll`, `page-zoom`, `page-pan`) with caption gradient, scroll/zoom/pan motion, matched page palette/fonts, and per-format section captures.
- Typed storytelling templates and validators in `engine/types/` for `launch`, `feature`, `hackathon`, `walkthrough`, `tutorial`, `short`, and `webpage`, plus storyboard options/scoring, evidence-backed scenes, and a critique pass (`engine/critique.js`) with motion timing (`engine/motion.js`).
- Wrapped two-line burned-in captions that auto-fit narrow vertical frames and preserve the active-word highlight.
- CLI validation, brand/tagline extraction, per-type voice pacing, vision review retries, and hardened Playwright capture.
- Unit tests for direction resolution, music style distinctness/seeding, webpage pipeline (theme contrast, landing HTML, storyboard, page-shot preservation), critique/motion, and release sync including `direction.js`, `page.js`, and `types/`.

### Fixed

- Bold burned-in captions now measure word widths with the actual heavy font, fixing jammed words and highlight box alignment.
- Edge TTS caption cues and `captions.srt` now keep the original scene text casing, acronyms, and punctuation via `realignCueText`.
- Voiceover clips are trimmed of lead/tail silence and long TTS sentence pauses are tightened with VTT cue times remapped, so narration flows without dead air.
- MP4 muxing no longer drops speech after the second internal pause (removed the destructive mid-clip `silenceremove` filter); audio timing now matches the rendered scene timings.
- Page-mode transitions no longer flash a full-frame color block over page screenshots during `pan-slide`.

## [1.1.0] - 2026-12-29

### Added

- Web Studio at `/?studio=1` with Create, Preview, Agent, and Settings tabs, offline script generation, procedural preview visuals, and CLI spec export.
- Redesigned landing page with scroll progress, scroll-reveal motion, animated counters, interactive CLI presets, mode storyboards, voice filter, and agent-skill install tabs.
- Self-hosted fonts, branded logo and favicon, and a demo video rendered with Vidsmith itself.
- GitHub star buttons with live count, issue and PR templates, CI workflow, contributing guide, code of conduct, security policy, and MIT license file.
- Engine test suite covering script generation, caption timing, voice normalization, cache hashing, repo inspection, review HTML, and release sync.

### Fixed

- Engine and web studio bugs around voice normalization, export options, and CLI error handling.
- Stale legacy artifacts and example references removed or generalized.

## [1.0.0] - 2026-12-20

### Added

- Initial public release: CLI engine, neural voices, Playwright and terminal capture, deterministic frame-stepped renderer, captions, music mixing, `-14 LUFS` mastering, evaluation gate, review studio, agent skill, and multi-format exports.
