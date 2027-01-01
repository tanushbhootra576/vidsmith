# Changelog

All notable changes to Vidsmith are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and versions follow [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Added

- Smoothness upgrades (`engine/motion.js` v3): motion presets (`off`, `calm`, `smooth`, `steady`, `snappy`, `hype`, `wild`) scale camera energy, easing pace, and beat pulse; attack-shaped beat envelope removes hard pulse steps; global-time camera drift keeps velocity continuous across scene cuts; arbitrary frame rates from 12 to 60 fps render natively frame-stepped (24, 25, 30, 48, 50, 60 included).
- More flexibility: `--transition` forces any of four new transitions (`slide-up`, `curtain`, `stripe-wipe`, plus existing `fade` and `none`) across scenes; `--color`/`--brandColor` overrides the theme accent across all scenes; `--grain` and `--vignette` accept `off|subtle|strong`; drifting ambient particles (`--no-particles` to disable); `--watermark` text badge; `--motion` preset override; `--musicVolume`, `--sfxVolume`, and `--no-sfx` audio controls; and two new seeded music styles (`synthwave`, `acoustic`) in both deterministic and live audio paths.
- Self-improving loop: `engine/learn.js` persistent learning ledger records eval + critique outcomes per direction, design variant, mode, and format; direction and variant selection use smoothed rewards, exploration bonuses, failure penalties, and idea-level memory to avoid repeating weak or identical runs. Ledger path is configurable (`--ledger`, `VIDSMITH_LEDGER_PATH`) and can be disabled (`--no-learn`); inspect with `node engine/cli.js learn`.
- Design genes (`engine/genes.js`): every direction exposes coherent variant pools for stage grammar, card style, title decoration/alignment, backdrop, caption style, transition, layout, motion pace, and tempo shift; variants are recorded in `project.json` and rendered with a new `motionPace` control.
- Iterating critique/refine pass: `critiqueOutput` can apply fixes, re-render, and re-review for multiple rounds (`--refine N`, `refine` CLI command), detects em-dash copy, and records round history in `critique.json`. Render runs auto-refine weak outputs and record outcomes automatically.
- `learn` and `refine` CLI commands plus `--refine`, `--no-refine`, `--no-learn`, and `--ledger` flags.
- Creative directions (`engine/direction.js`): ten complete visual and audio identities (`ink-editorial`, `brutal-poster`, `midnight-terminal`, `swiss-modern`, `neon-dusk`, `warm-zine`, `deep-blueprint`, `solar-cinema`, `mono-noir`, `cobalt-pop`) resolved per idea with `--vibe auto|<id>|random` and `--seed`.
- Each direction bundles a palette, display/body/mono typography, title decoration, card style, frame, backdrop, caption style, transition, music style, tempo, and default voice.
- New renderer styles: typography-aware titles and cards, ten backdrop treatments (`paper`, `stripes`, `dots`, `scanlines`, `blueprint`, `gradient-mesh`, `vignette`, `sunburst`, `blocks`, and existing solids/gradients), six caption treatments (`clean`, `minimal`, `boxed`, `neon`, `bold`, `off`), frame overlays (`cinema`, `brutal`, `print`, `terminal`, plus existing), and scene transitions (`halftone`, `flash`, `zoom-morph`, `wipe`, `pan-slide`, `shutter`, `iris`, `glitch`).
- Seeded procedural music styles (`ambient`, `beat`, `lofi`, `pulse`, `cinematic`, `chiptune`, `uplift`) sharing key, progression, and timbre variation between the deterministic MP4 renderer and Web Audio preview.
- Cinematic motion layer (`engine/motion.js` v2, `engine/render.js`): continuous camera drift, push-in, settle, and beat pulse per scene; kinetic staggered title and text reveals; animated captions with sliding active-word pops; time-animated backdrops; card micro-animations (glowing stat rings and counters, pulsing diagram nodes, checklist row highlights, compare shine); incoming/outgoing transition overlays with accent edges; and a subtle atmosphere pass (vignette, drifting light, static grain).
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
- Generated scripts and critique fixes now normalize em dashes so copy checks stay clean.

### Removed

- Browser app view and its studio routes, tabs, and source modules. The website is now a single product/landing page; all video creation runs through the terminal CLI or agent skill.

### Changed

- Cleaned up the repository layout for open-source contributors: the product site now lives in `site/`, copy-ready specs live in `examples/`, architecture docs live in `docs/`, and maintenance scripts live in `scripts/` (including `npm run sync` for release mirrors). Root-level package, contribution, security, conduct, changelog, and license files stay at the repository root.
- Richer deterministic audio and live sound design: scene-cut risers, whooshes, and impacts, extra percussion and arp/hi-hat layers per music style, and fuller reveal/CTA chimes while keeping every style seeded and bit-deterministic.
- Rewrote the README with a structured quick start, usage recipes, CLI/spec reference, project map, self-improving design guide, and contributor workflow.

## [1.1.0] - 2026-12-29

### Added

- Redesigned landing page with scroll progress, scroll-reveal motion, animated counters, interactive CLI presets, mode storyboards, voice filter, and agent-skill install tabs.
- Self-hosted fonts, branded logo and favicon, and a demo video rendered with Vidsmith itself.
- GitHub star buttons with live count, issue and PR templates, CI workflow, contributing guide, code of conduct, security policy, and MIT license file.
- Engine test suite covering script generation, caption timing, voice normalization, cache hashing, repo inspection, review HTML, and release sync.

### Fixed

- Engine bugs around voice normalization, export options, and CLI error handling.
- Stale legacy artifacts and example references removed or generalized.

## [1.0.0] - 2026-12-20

### Added

- Initial public release: CLI engine, neural voices, Playwright and terminal capture, deterministic frame-stepped renderer, captions, music mixing, `-14 LUFS` mastering, evaluation gate, local review timeline, agent skill, and multi-format exports.
