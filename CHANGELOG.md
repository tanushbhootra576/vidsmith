# Changelog

All notable changes to Vidsmith are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and versions follow [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Fixed

- Bold burned-in captions now measure word widths with the actual heavy font, fixing jammed words and highlight box alignment.
- Edge TTS caption cues and `captions.srt` now keep the original scene text casing, acronyms, and punctuation via `realignCueText`.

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
