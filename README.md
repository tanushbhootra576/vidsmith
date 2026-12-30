<div align="center">

<img src="public/logo.svg" alt="Vidsmith" height="64" />

# Vidsmith

**Turn any repo, live app, or idea into a finished short video — from one command.**

Script · Neural voiceover · Live app capture · Word-synced captions · `-14 LUFS` audio master · Automated QA

[![CI](https://github.com/tanushbhootra576/vidsmith/actions/workflows/ci.yml/badge.svg)](https://github.com/tanushbhootra576/vidsmith/actions/workflows/ci.yml)
[![MIT License](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Node](https://img.shields.io/badge/node-%3E%3D20-339933?logo=nodejs&logoColor=white)](https://nodejs.org)
[![GitHub stars](https://img.shields.io/github/stars/tanushbhootra576/vidsmith?style=flat&logo=github)](https://github.com/tanushbhootra576/vidsmith/stargazers)
[![PRs welcome](https://img.shields.io/badge/PRs-welcome-ff5a2a.svg)](CONTRIBUTING.md)

[Watch the demo](public/demo/vidsmith-demo.mp4) · [Quick start](#quick-start) · [Self-improving design](#self-improving-design) · [CLI reference](#cli-reference) · [Agent skill](#use-with-your-coding-agent) · [Contributing](CONTRIBUTING.md)

</div>

---

<a href="public/demo/vidsmith-demo.mp4">
  <img src="public/demo/poster.png" alt="Watch the 40 second Vidsmith demo rendered by Vidsmith itself" width="100%" />
</a>

<p align="center">
  <a href="public/demo/vidsmith-demo.mp4"><strong>▶ Watch the 40-second demo</strong></a>
  &nbsp;·&nbsp; rendered end-to-end by Vidsmith from <a href="docs/demo/spec.json"><code>docs/demo/spec.json</code></a>
</p>

---

## Why Vidsmith

Making a demo video for a project usually means recording 14 takes, hand-timing subtitles, fighting your editor for a vertical cut, and guessing whether the audio is too quiet. Vidsmith replaces that with a reproducible pipeline:

| Manual video workflow | Vidsmith |
|---|---|
| Record the screen, miss a click, re-record | **Playwright capture** drives your real app and **live terminal capture** runs real commands |
| Paste scripts into a TTS website, slice clips by hand | **Neural voiceover** with accent + voice presets and **SHA-256 clip caching** |
| Hand-time subtitles in an editor | **Word-synced captions** burned into the frame, plus `captions.srt` |
| Re-edit three times for YouTube, Reels, and square posts | **`--all-formats`** renders `16:9`, `9:16`, and `1:1` from one spec, reusing cached voice clips |
| Notice a bad line after export | **`review`** opens a local click-to-edit timeline that re-renders in the background |
| Guess whether audio or pacing is broken | **`eval`** audits streams, resolution, loudness (`-14 LUFS`), pacing, and continuity into `eval.json` |
| Repeat the same look or repeat the same mistake | **`critique` + `refine` + `learn`** score every render, auto-fix scenes, re-render, and log winning design genes in a persistent ledger |

No required API keys. No cloud upload. Everything runs locally on your machine.

---

## Highlights

- **One command from idea to MP4** — script, voice, visuals, captions, music, mastering, and QA.
- **Webpage-first videos** — build a real landing page or point Vidsmith at an existing URL/HTML file; Vidsmith screenshots every section at the target aspect ratio, writes narration from the page's own copy, then adds voice, captions, music, and mastering.
- **Real capture, not mockups** — launch a local dev server or shallow-clone a public repo, then record the actual UI with Playwright.
- **Frame-stepped deterministic renderer** — every frame is composed at exact integer timing; no dropped frames or screen-recorder jitter.
- **Ten creative directions, picked per idea** — each video gets its own palette, typography, card/frame language, backdrop, captions, transition, music style, tempo, and default voice. Different ideas do not share one template.
- **Five rich visual card types** — `terminal`, `diagram`, `stat`, `compare`, and `text-mask` for videos that don't need a screen recording.
- **Six storytelling modes** — `launch`, `feature`, `hackathon`, `walkthrough`, `tutorial`, and `webpage`, each with its own scene structure and pacing.
- **Ten voices across Indian, US, and UK English** — male and female neural voices, with offline fallbacks.
- **Audio that is ready to publish** — seven seeded procedural music styles or a custom music bed, mixed with voiceover and normalized to `-14 LUFS` / `-1 dBTP`.
- **Self-improving design** — every render changes its framing, card style, backdrop, alignment, captions, transition, and motion through seeded design genes; eval + critique auto-fix weak scenes and record outcomes in a learning ledger so future runs pick stronger, non-repeating variants.
- **Agent skill included** — install `vidsmith-video` so your coding agent can plan and render videos for you.
- **Zero-config extras** — SRT captions, posting pack, HTML player, embed snippet, thumbnails, and a `-14 LUFS` loudness report.

---

## Quick start

### Requirements

- **Node.js 20+**
- **FFmpeg** — either on `PATH`, or via `pip install imageio-ffmpeg` (Vidsmith resolves it automatically)
- **A voice backend** — `pip install edge-tts` for free neural voices, or use offline `piper` / `kokoro`, Windows SAPI, or ElevenLabs
- **Playwright Chromium** for live app capture (or an installed Chrome/Edge browser; Vidsmith falls back automatically)

### Install

```bash
git clone https://github.com/tanushbhootra576/vidsmith.git
cd vidsmith

npm install
cd engine && npm install && cd ..

# Free neural voices + FFmpeg binary
python -m pip install edge-tts imageio-ffmpeg
```

`npm run video -- <command>` forwards everything to the CLI engine.

### 1. Idea to video

```bash
npm run video -- create --yes \
  --idea "5 terminal shortcuts that save hours" \
  --format landscape \
  --vibe auto \
  --quality 1080p --fps 30 \
  --out vidsmith-output/shortcuts
```

### 2. One-command repo demo

Shallow-clone any public repo, auto-detect its stack and dev server, record a live walkthrough, and clean up the temp folder:

```bash
npm run video -- demo \
  --repo https://github.com/your-org/your-app \
  --mode hackathon \
  --install
```

### 3. Record your local app

```bash
npm run video -- demo \
  --url http://localhost:3456 \
  --cmd "npm run dev -- -p 3456" \
  --mode tutorial \
  --accent us --gender male \
  --format 16:9 --out vidsmith-output/tutorial
```

### 4. Webpage first: build the page, then film it

Vidsmith can create the webpage before the video and then turn that actual page into the video. It writes a real, responsive landing page, screenshots each section at the output aspect ratio (`page-shots/`), writes narration from the page's own copy (`page.json`), and finishes with voice, captions, music, and mastering:

```bash
# Generate a landing page from an idea, capture it, then render the video
npm run video -- page \
  --idea "Nimbus — analytics that ship themselves" \
  --vibe brutal-poster --format 16:9 --length 32 \
  --out vidsmith-output/nimbus-page

# Or capture an existing page (URL or local HTML) and skip the screen-recorder entirely
npm run video -- page --url http://localhost:5173 --format 9:16 --out vidsmith-output/site-page
npm run video -- page --html public/index.html --vibe swiss-modern --out vidsmith-output/html-page
```

The generated page picks up the resolved vibe's palette, fonts, and layout. For captured URLs/HTML, Vidsmith extracts the page's real palette, heading font, and brand name. `--all-formats` captures and renders each ratio separately so vertical and square cuts are composed for their frame rather than cropped. Outputs include `page/index.html`, `page.json`, and `page-shots/section-*.png` alongside the usual bundle.

### 5. One spec, every aspect ratio

```bash
npm run video -- create --yes \
  --idea "How our CLI saves an hour a day" \
  --accent uk --gender male \
  --quality 1080p --fps 60 \
  --all-formats --out vidsmith-output/all-cuts
```

### 6. Review, refine, and verify

```bash
npm run video -- review vidsmith-output/tutorial   # local click-to-edit timeline + background re-render
npm run video -- eval vidsmith-output/tutorial     # streams, loudness, pace, continuity report
npm run video -- critique vidsmith-output/tutorial # strict editor review + auto-fix + re-render
npm run video -- refine vidsmith-output/tutorial --rounds 2  # iterate fixes until clean or capped
npm run video -- learn                             # inspect the persistent learning ledger
npm run video -- pitch --idea "Your product"       # three story modes + the full vibe library
npm run video -- voices                            # every voice ID and neural mapping
```

---

## What you get

Every run writes a self-contained, inspectable bundle to `--out`:

| File | Purpose |
|---|---|
| `video.mp4` | H.264/AAC master (or per-ratio subfolders with `--all-formats`) |
| `video.webm` | Web preview from the browser capture pass |
| `thumbnail.png`, `preview.png` | Cover image and mid-video still |
| `captions.srt` | Subtitle file synced to the real audio duration |
| `script.txt`, `plan.md` | Final narration, visual notes, and the generated plan |
| `project.json` | Full resolved spec, scene timings, score, and voiceover metadata |
| `POSTING.md` | Post caption, hashtags, and chapter list |
| `player.html`, `embed.html` | Ready-to-open local player and embed snippet |
| `eval.json`, `eval/frame-*.png` | Automated QA verdict plus extracted inspection frames |
| `critique.json`, `critique-frames*/` | Editor review dimensions, timestamped problems, applied fixes, and refine rounds |
| `page/index.html`, `page.json`, `page-shots/` | Webpage-first runs: the generated/captured page, extracted page metadata, and per-section screenshots |

---

## How it works

```mermaid
flowchart TD
    A[idea / --repo / --url / spec.json / page --html --url] --> P[page.js<br/>build or load webpage + section screenshots]
    A --> B[brain.js<br/>script, beats, captions, score]
    P --> B
    B --> C{voice.js}
    C -->|edge-tts / piper / kokoro / SAPI / ElevenLabs| D[voice clips + VTT cues<br/>SHA-256 cached]
    B --> E[capture.js<br/>Playwright UI + terminal]
    D --> F[render.js<br/>deterministic frame-stepped compositor]
    E --> F
    F --> G[edit.js<br/>FFmpeg encode + -14 LUFS master]
    G --> H[eval.js<br/>streams, loudness, pace, continuity]
    H --> I[critique.js<br/>strict editor review + auto-fixes]
    I -->|weak scenes| F
    H --> J[learn.js<br/>outcome ledger: direction + design genes]
    J -.->|next run picks stronger, non-repeating variant| A
```

Read [ARCHITECTURE.md](ARCHITECTURE.md) for the module-by-module breakdown.

---

## Modes

| Mode | Best for | Structure |
|---|---|---|
| `webpage` | Launch pages, landing page tours, site promos made from the page itself | Real page hero → feature sections → proof/stats → CTA, with page-section screenshots and page copy narration |
| `hackathon` | Demos, investor pitches, launch posts | Hook → live proof → architecture → impact stat → repo CTA |
| `tutorial` | YouTube tutorials and docs | Topic intro → step-by-step capture → highlight result → next steps |
| `launch` | Product launches and feature tours | Result first → problem → product reveal → feature moments → CTA |
| `feature` | Single feature spotlights | Hook → feature in action → outcome |
| `walkthrough` | Guided product tours | Overview → primary workflow → CLI/API proof → summary |
| `short` | Vertical tips and hooks | Punchy vertical micro-story with a tight loop |

`page` mode uses `page-hero`, `page-scroll`, `page-zoom`, and `page-pan` shots driven by real screenshots of the page, with `page-section` evidence in the storyboard.

Mix **rich visual cards** directly into `spec.json` when there is no UI to record:

- `terminal` — animated shell card; works with static lines or live command output
- `diagram` — node-and-arrow architecture flow
- `stat` — animated metric counter
- `compare` — before/after split comparison
- `text-mask` — kinetic typography title card

---

## Creative directions

Every run resolves a **vibe** — a complete visual and audio identity — from the idea:

```bash
npm run video -- create --yes --idea "your idea"          # --vibe auto (default): deterministic per idea
npm run video -- create --yes --idea "your idea" --vibe brutal-poster
npm run video -- create --yes --idea "your idea" --vibe random --seed 7
```

Different ideas hash to different directions automatically, so a launch for one project does not look or sound like another. Within each direction, design genes vary the landscape stage grammar (`full-bleed-editorial`, `bento-tiles`, `cinema-stage`, `cli-workbench`), card style, backdrop, title alignment/decoration, caption treatment, transition, motion pace, and tempo — so even a repeated idea gets a fresh, coherent composition instead of a clone. Without a ledger (or with `--no-learn`), the same idea, vibe, and seed reproduce the same result; with learning enabled, repeated runs steer toward stronger or fresher variants. `--vibe <id>` forces a direction; individual `--theme`, `--frame`, `--bg`, `--layout`, `--captionStyle`, `--music`, `--bpm`, or voice flags override only those fields.

| Vibe | Theme | Frame | Background | Captions | Music (BPM) | Voice |
|---|---|---|---|---|---|---|
| `ink-editorial` | `ink-paper` | `clean` | `paper` | `clean` | lofi (84) | `hollie` |
| `brutal-poster` | `brutal-signal` | `brutal` | `stripes` | `bold` | beat (124) | `kabir` |
| `midnight-terminal` | `midnight-phosphor` | `terminal` | `scanlines` | `minimal` | chiptune (132) | `ryan` |
| `swiss-modern` | `swiss-red` | `minimal` | `blueprint` | `boxed` | pulse (116) | `oliver` |
| `neon-dusk` | `neon-dusk` | `cinema` | `gradient-mesh` | `neon` | pulse (112) | `zara` |
| `warm-zine` | `warm-zine` | `print` | `dots` | `bold` | lofi (90) | `meera` |
| `deep-blueprint` | `deep-blueprint` | `minimal` | `blueprint` | `minimal` | cinematic (76) | `vikram` |
| `solar-cinema` | `solar-plum` | `cinema` | `sunburst` | `bold` | cinematic (92) | `aarav` |
| `mono-noir` | `mono-cinema` | `cinema` | `vignette` | `clean` | ambient (70) | `emma` |
| `cobalt-pop` | `cobalt-cream` | `clean` | `blocks` | `boxed` | uplift (122) | `priya` |

Each direction also sets display/body/mono fonts, title tracking/casing, card styling, title decoration, a scene transition (`halftone`, `flash`, `zoom-morph`, `wipe`, `pan-slide`, `shutter`, `iris`, `glitch`), and a seeded music arrangement. `project.json` records the resolved direction, theme, frame, background, captions, music, BPM, and voice.

---

## Voices

Select a voice by ID (`--voice priya`), or by accent and gender (`--accent in|us|uk --gender male|female`):

| Accent | Male | Female |
|---|---|---|
| **Indian (`in`)** | `aarav`, `vikram` | `priya`, `meera` |
| **US (`us`)** | `ryan`, `kabir` | `zara`, `emma` |
| **UK (`uk`)** | `oliver` | `hollie` |

- Run `npm run video -- voices` for the full mapping.
- Voice clips and timing cues are cached in `~/.vidsmith/cache/voice`, keyed by text, voice, rate, pitch, and engine. Exporting multiple formats or re-rendering visuals does not re-synthesize audio.
- Fallback order: `edge-tts` → local `piper` / `kokoro` → Windows SAPI. Pass `--voiceover elevenlabs --elevenlabs-key ...` to use ElevenLabs explicitly.

---

## CLI reference

```text
node engine/cli.js create  --idea "..." [--vibe auto|<id>|random] [--seed X] [--yes] [render flags]
node engine/cli.js page    [--idea "..." | --html landing.html | --url http://localhost:5173 [--cmd "npm run dev"] | --repo DIR] [--vibe auto|<id>|random] [render flags]
node engine/cli.js demo    --repo <github-url> | --url <app-url> [--cmd "..."] [--mode launch|feature|hackathon|tutorial|walkthrough|short|webpage] [--vibe auto|<id>|random]
node engine/cli.js run     spec.json [--vibe auto|<id>|random] [--out DIR] [--all-formats]
node engine/cli.js review  <output-dir>
node engine/cli.js eval    <output-dir>
node engine/cli.js critique <output-dir> [--no-rerender]
node engine/cli.js refine  <output-dir> [--rounds 2] [--no-rerender]
node engine/cli.js learn   [--json] [--reset] [--path FILE]
node engine/cli.js pitch   --idea "..."
node engine/cli.js voices
```

**Render flags**

| Flag | Values | Notes |
|---|---|---|
| `--mode` | `launch`, `feature`, `hackathon`, `walkthrough`, `tutorial`, `short`, `webpage` | Storytelling structure; `webpage` films a real page |
| `--idea` | text | Product name and optional tagline (`"Brand — tagline"`) |
| `--url` | URL | Live app/page URL (in `page` mode: capture this webpage; optional `--cmd` starts its dev server) |
| `--html` / `--page` | path or URL | Capture a local HTML page, or pass a URL as shorthand for `--url` |
| `--repo` | git URL or path | Clone/inspect a repo; in `page` mode captures its local landing page if present |
| `--format` | `16:9`, `9:16`, `1:1` (or `portrait` / `landscape` / `square`) | Single output ratio |
| `--all-formats` | flag | Render all three ratios from one spec |
| `--quality` / `--fps` | `720p`, `1080p` / `30`, `60` | Output resolution and frame rate |
| `--vibe` | `auto` (default), `random`, or a direction ID | Full visual + audio direction; `--vibe auto` picks per idea |
| `--seed` | value | Repeatable pick for `--vibe random` and seeded music key/progression |
| `--theme` | built-in theme IDs, `custom`, `none` | Override the vibe's palette (`editorial-light`, `clean-dark`, `warm-paper`, `forest-ink`, `slate-blue`, `ink-paper`, `brutal-signal`, `midnight-phosphor`, `swiss-red`, `neon-dusk`, `deep-blueprint`, `solar-plum`, `mono-cinema`, `cobalt-cream`) |
| `--frame` | `clean`, `none`, `minimal`, `browser`, `cinema`, `brutal`, `print`, `terminal` | Override screen-capture framing |
| `--bg` | `solid`, `subtle-gradient`, `paper`, `stripes`, `dots`, `scanlines`, `blueprint`, `gradient-mesh`, `vignette`, `sunburst`, `blocks`, `none` | Override background treatment |
| `--captionStyle` | `clean`, `bold`, `neon`, `minimal`, `boxed`, `off`/`none` | Override burned-in caption style |
| `--music` | `off`, `ambient`, `beat`, `lofi`, `pulse`, `cinematic`, `chiptune`, `uplift` | Override procedural music style |
| `--bpm`, `--snap-beat` | number, flag | Tempo and beat-aligned timing |
| `--voiceover` | `auto`, `edge`, `sapi`, `piper`, `kokoro`, `elevenlabs`, `off` | Voice backend |
| `--logo` | path | Watermark image |
| `--musicTrack` | path | Custom audio bed |
| `--displayUrl` | text | Address bar text for browser framing |
| `--deterministic` / `--no-deterministic` | flag | Frame-stepped renderer (default on when FFmpeg exists) |
| `--mp4` / `--no-mp4` | flag | Force or disable MP4 export |
| `--refine` / `--no-refine` | number, flag | Critique + auto-fix + re-render rounds after the first render (default 1, `--refine 2` for deeper iteration) |
| `--learn` / `--no-learn` | flag | Enable/disable reading and updating the learning ledger (default on) |
| `--ledger` | path | Override the learning ledger path (or `VIDSMITH_LEDGER_PATH`) |

<details>
<summary><strong>Example spec.json</strong></summary>

```json
{
  "idea": "Acme Analytics — dashboards that answer questions",
  "mode": "hackathon",
  "format": "16:9",
  "quality": "1080p",
  "fps": 30,
  "vibe": "auto",
  "layout": "split",
  "voice": "aarav",
  "theme": "custom",
  "customTheme": {
    "bg": "#0d0d12",
    "fg": "#f4efe4",
    "accent": "#ff5a2a",
    "muted": "#a8a4b3",
    "surface": "#15151c",
    "border": "rgba(244,239,228,0.14)"
  },
  "frame": "browser",
  "captionStyle": "bold",
  "music": "ambient",
  "displayUrl": "github.com/your-org/your-app",
  "url": "http://localhost:3456",
  "cmd": "npm run dev -- -p 3456",
  "steps": [
    { "scene": 1, "kind": "type", "target": "Ask a question", "value": "Revenue by region this quarter" },
    { "scene": 1, "kind": "press", "value": "Enter" },
    { "scene": 2, "kind": "waitFor", "target": "Revenue" },
    { "scene": 2, "kind": "highlight", "target": "Revenue" }
  ],
  "scenes": [
    {
      "role": "Hook",
      "visualType": "text-mask",
      "headline": "ACME ANALYTICS",
      "text": "Most dashboards make you hunt for the answer. This one just shows you."
    },
    {
      "role": "Proof",
      "visualType": "terminal",
      "terminalLines": [
        { "kind": "cmd", "text": "npx acme-analytics --port 3456" },
        { "kind": "out", "text": "ready in 420ms · connected to warehouse" }
      ],
      "text": "Ask a question in plain English and get a cited chart in seconds."
    },
    {
      "role": "Proof",
      "side": "left",
      "eyebrow": "LIVE QUERY",
      "headline": "Ask. Verify. Share.",
      "bullets": ["Works on your warehouse", "Every number is traceable", "Share a live link"],
      "text": "Type a question and watch it build a traceable answer."
    }
  ]
}
```

Run it with `npm run video -- run spec.json --out vidsmith-output/acme`.

Any visual or audio field you leave out (`theme`, `frame`, `background`, `layout`, `captionStyle`, `music`, `bpm`, `voice`) follows the resolved `vibe` plus the chosen design genes; the fields above show explicit overrides. `project.json` stores the resolved values, the design variant, and its genes.

</details>

---

## Self-improving design

Every run follows a closed loop: resolve direction → choose design genes → script/storyboard → voice/capture → render → eval → critique → auto-fix/refine → record outcome.

- **Design genes** (`engine/genes.js`): each direction exposes coherent variant pools for stage grammar, card style, decoration, title alignment, backdrop, caption style, transition, layout, motion pace, and tempo. A variant is deterministic per idea/seed when the ledger is not steering selection; each render records its `variant` and `genes` in `project.json`.
- **Critique + refine** (`engine/critique.js`): `reviewAsStrictEditor` audits hook timing, readability, repeated shots, product proof, transitions, static holds, pacing, and em-dash copy; `critiqueOutput` applies timestamped fixes, re-renders, and can iterate multiple rounds (`--refine N`, default 1 round in-run and stops early when clean). The same loop is available as `npm run video -- refine <output-dir> --rounds 2` (default 2 rounds).
- **Learning ledger** (`engine/learn.js`): every finished run is scored from eval checks + critique results and recorded with its direction, variant, mode, format, and failure signatures. `resolveDirection('auto')` and gene selection use those stats (Bayesian average + exploration bonus + failure penalty) to favor stronger directions/variants and avoid repeating a variant or a failing combination for the same idea. Ledger writes are best-effort and never fail a render.
- **Location**: `~/.vidsmith/learning.json` by default. Override with `--ledger FILE`, `VIDSMITH_LEDGER_PATH=FILE`, or disable with `--no-learn` / `VIDSMITH_LEDGER_PATH=off`. Inspect with `npm run video -- learn` (add `--json` or `--reset`).

Explicit user choices (`--vibe <id>`, `--theme`, `--frame`, `--bg`, `--layout`, `--captionStyle`, `--music`, `--bpm`, `--voice`, `--seed`, or storyboard files) always win over genes and learning.

---

## Use with your coding agent

Install the `vidsmith-video` skill once and your coding agent can plan, write, and render videos for your repos:

```powershell
# Windows
.\skill\install.ps1
```

```bash
# macOS / Linux
./skill/install.sh all
```

Then ask:

> Use vidsmith-video: make a 45 second portrait launch video about "5 terminal shortcuts that save hours", Indian female voice, editorial light theme, for YouTube Shorts.

---

## Development

```bash
npm test          # engine unit + sync tests
npx tsc -b        # typecheck the product page
npm run lint      # oxlint
npm run build     # production build of the product page
```

The source of truth for the engine lives in `engine/`. `release/vidsmith-skill-engine/` is the distributable copy and is kept byte-identical for source files by a test. Skill text in `skill/vidsmith-video/SKILL.md` is mirrored to `.opencode/skills/vidsmith-video/` and the release bundle.

### Reproducing the demo

The README video is built by the project itself:

```bash
npm run video -- run docs/demo/spec.json --out vidsmith-output/vidsmith-demo
cp vidsmith-output/vidsmith-demo/video.mp4 public/demo/vidsmith-demo.mp4
cp vidsmith-output/vidsmith-demo/thumbnail.png public/demo/poster.png
```

---

## Contributing

Contributions are welcome — new visual cards, voices, caption styles, docs, and bug reports all help.

- Read [CONTRIBUTING.md](CONTRIBUTING.md) for setup and pull request expectations.
- Pick an issue labeled `good first issue` or open a feature request.
- Follow the [Code of Conduct](CODE_OF_CONDUCT.md).
- Report security issues privately as described in [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE) © Tanush Bhootra

---

<div align="center">

**If Vidsmith saves you an afternoon, give it a star — it helps other developers find the project.**

[![Star on GitHub](https://img.shields.io/badge/⭐%20Star%20on%20GitHub-tanushbhootra576%2Fvidsmith-ff5a2a?style=for-the-badge&logo=github&logoColor=white)](https://github.com/tanushbhootra576/vidsmith/stargazers)
&nbsp;
[![Fork](https://img.shields.io/badge/Fork%20the%20repo-0d0d12?style=for-the-badge&logo=github&logoColor=white)](https://github.com/tanushbhootra576/vidsmith/fork)
&nbsp;
[![Open an issue](https://img.shields.io/badge/Open%20an%20issue-d9f76a?style=for-the-badge&logo=github&logoColor=0d0d12)](https://github.com/tanushbhootra576/vidsmith/issues/new/choose)

</div>
