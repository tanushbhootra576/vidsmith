# Contributing to Vidsmith

Thanks for helping make Vidsmith better. This guide covers setup, project layout, checks, and what a good pull request looks like.

## Set up the repository

Requires Node.js 20+.

```bash
git clone https://github.com/tanushbhootra576/vidsmith.git
cd vidsmith

# CLI engine dependencies (Playwright)
cd engine
npm install
cd ..

# Product site dependencies (React, Vite, Tailwind)
npm --prefix site install
```

For end-to-end rendering, also install FFmpeg (or `pip install imageio-ffmpeg`), a voice backend (`pip install edge-tts`), and optionally a Chromium binary for Playwright:

```bash
cd engine && npx playwright install chromium && cd ..
```

Vidsmith also falls back to an installed Chrome/Edge browser and offline voice backends, so the full test suite works without any of these.

## Project layout

| Path | Purpose |
|---|---|
| `engine/` | CLI engine source of truth: pipeline, renderer, voice, capture, eval, learning loop, and tests. |
| `engine/types/` | Storytelling mode definitions and validators. |
| `examples/` | Copy-ready specs, including the README demo. |
| `site/` | Product landing page (React + Vite + TypeScript + Tailwind CSS v4). |
| `skill/` | `vidsmith-video` agent skill and installers (`install.ps1`, `install.sh`). |
| `.opencode/skills/` | OpenCode-discoverable mirror of the skill. |
| `docs/` | Architecture and long-form documentation. |
| `scripts/` | Maintenance scripts (release sync). |
| `release/vidsmith-skill-engine/` | Distributable copy of the engine and skill. |

## Run checks before opening a PR

```bash
npm test            # engine unit + sync tests (offline)
npm run typecheck   # typecheck the product site
npm run lint        # oxlint
npm run build       # production build of the product site
```

All four should pass. Tests must remain offline: do not add tests that launch browsers, hit the network, or write to the home directory.

## Syncing engine and skill copies

`engine/` and `skill/` are the source of truth. The release bundle and `.opencode` skill are mirrors enforced by a test. After editing an engine module, a mode definition, an installer, or `skill/vidsmith-video/SKILL.md`, run:

```bash
npm run sync
```

This copies engine files and `engine/types/` into `release/vidsmith-skill-engine/engine/`, and mirrors `SKILL.md` to `.opencode/skills/vidsmith-video/SKILL.md` and `release/vidsmith-skill-engine/skill/vidsmith-video/SKILL.md`.

## Good first contributions

- A new offline script template or theme in `engine/brain.js`
- A new creative direction in `engine/direction.js`, design-gene pool in `engine/genes.js`, music style in `engine/edit.js` + `engine/render.js`, or backdrop/card style in `engine/render.js`
- Learning-loop or critique improvements in `engine/learn.js` / `engine/critique.js`
- Product-site accessibility, copy, or responsive fixes in `site/src/`
- New examples in `examples/` or documentation improvements in `docs/`

## Pull request guidelines

- Keep one logical change per PR and describe the user-visible outcome.
- Link the issue it closes when there is one.
- Include the command or spec you used to verify the change and the relevant output.
- Do not commit rendered videos, `vidsmith-output/`, `dist/`, `node_modules/`, API keys, or personal examples in shared docs.
- Follow the existing code style: plain ESM in `engine/`, TypeScript + Tailwind in `site/`, no new runtime dependencies unless discussed in an issue first.
- Use `npm run video -- ...` to try the CLI locally. Rendering writes to `vidsmith-output/` by default, which is gitignored.

## Reporting bugs

Use the bug report template and include your OS, Node version, the exact command or spec, and the full error output. For rendering issues, attach `eval.json` from the output folder if it exists.

## Code of conduct

By participating you agree to follow our [Code of Conduct](CODE_OF_CONDUCT.md).
