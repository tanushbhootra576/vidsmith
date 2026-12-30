# Contributing to Vidsmith

Thanks for helping make Vidsmith better. This guide covers setup, the project layout, and what a good pull request looks like.

## Set up the repo

```bash
git clone https://github.com/tanushbhootra576/vidsmith.git
cd vidsmith
npm install
cd engine && npm install && cd ..
```

For end-to-end rendering also install FFmpeg (or `pip install imageio-ffmpeg`) and a neural voice backend (or `pip install edge-tts`).

## Run checks before opening a PR

```bash
npm test          # engine unit + sync tests
npx tsc -b        # typecheck the product page
npm run lint      # oxlint
npm run build     # production build
```

All four should pass. If your change touches `engine/`, copy the changed file into `release/vidsmith-skill-engine/engine/` as well — a test enforces that both copies stay byte-identical. Skill edits go in `skill/vidsmith-video/SKILL.md` and must be mirrored to `.opencode/skills/vidsmith-video/SKILL.md` and `release/vidsmith-skill-engine/skill/vidsmith-video/SKILL.md`.

## Good first contributions

- A new offline script template or theme in `engine/brain.js`
- A new creative direction in `engine/direction.js`, design-gene pool in `engine/genes.js`, music style in `engine/edit.js` + `engine/render.js`, or backdrop/card style in `engine/render.js`
- Learning-loop improvements in `engine/learn.js` / `engine/critique.js` or accessibility/product-page fixes in `src/LandingPage.tsx`
- Documentation, examples, or a bug report with a minimal spec that reproduces the issue

## Pull request guidelines

- Keep one logical change per PR and describe the user-visible outcome.
- Link the issue it closes when there is one.
- Include the command or spec you used to verify the change and the relevant output.
- Do not commit rendered videos, `vidsmith-output/`, `node_modules/`, API keys, or personal examples in shared docs.
- Follow the existing code style: plain ESM in `engine/`, TypeScript + Tailwind in `src/`, no new runtime dependencies unless discussed in an issue first.

## Reporting bugs

Use the bug report template and include your OS, Node version, the exact command or spec, and the full error output. For rendering issues, attach `eval.json` from the output folder if it exists.

## Code of conduct

By participating you agree to follow our [Code of Conduct](CODE_OF_CONDUCT.md).
