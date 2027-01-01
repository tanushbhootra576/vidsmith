---
name: vidsmith-video
description: Create a complete short video in MP4 format (plan, script, voiceover with Indian/US/UK male & female voices, user-chosen theme/frame/background, burned-in captions, and real stream/visual evaluation) using the terminal-only Vidsmith CLI engine. Use when the user asks to make/create/generate a video, reel, short, TikTok, YouTube Short, promo clip, or asks "use vidsmith" / "use my skill to make a video".
---

# Vidsmith Video — terminal-only CLI video pipeline

You are running the **terminal-only** Vidsmith CLI pipeline (`engine/cli.js`): clarify → design (with UI/UX anti-slop skills) → script → voiceover → render MP4 → evaluate + critique → auto-fix/refine → record the outcome in the learning ledger → deliver files. Every run learns which direction and design genes score best and avoids repeating failures.

## 1. Find the engine

Resolve the engine directory in this order, first hit wins:

1. `$VIDSMITH_ENGINE` environment variable (folder containing `cli.js`)
2. `~/.vidsmith/engine/cli.js`
3. `<this-repository>/engine/cli.js` — if you are running inside the Vidsmith repo, `./engine/cli.js`
4. Search the workspace for `engine/cli.js` next to a `brain.js`

If not found, tell the user to clone/copy the Vidsmith repo (or run `skill/install.ps1` / `skill/install.sh`) and stop.

If `<engine>/node_modules` is missing, install once:

```bash
cd <engine> && npm install
npx playwright@1.49.0 install chromium   # falls back to Edge/Chrome if already installed
```

For **MP4 export**, `ffmpeg` is required (resolved automatically from PATH or Python `imageio-ffmpeg`):
```bash
python -m pip install imageio-ffmpeg
```

## 2. Apply UI/UX & Anti-Slop Design Skills (MANDATORY)

Before choosing or designing any frame, theme, background, or custom scene layout, load and apply your available UI/UX & anti-slop design skills (such as `antislop-ui`, `frontend-design`, `antislop-code`). Every video frame must obey these rules:

- **No AI-slop defaults:** never force a dark-mode grid + radial orange glow orb, fake macOS traffic-light dots, decorative emojis, or "AI / LIVE DEMO" capsule eyebrow pills above headlines unless the user explicitly asks for them.
- **Vary every output:** Vidsmith resolves a full creative direction (`vibe`) from the idea (`--vibe auto`, the default): palette, typography, card/frame language, backdrop, captions, transition, music style, tempo, and voice. Two different ideas should not look or sound like the same template. Do not override the vibe with one hardcoded look; only set individual visual/audio fields when the user explicitly asks for them.
- **Let the user decide:** honor explicit user preferences for theme, frame, background, captions, music, voice, motion (`--motion`), transition (`--transition`), accent (`--color`), grain/vignette, watermark, and fps (up to 60). Otherwise leave those fields unset (or `"auto"`) so the direction chooses them. `--vibe <id>` forces a direction, `--seed` repeats a random pick, and `pitch` lists all ten directions.
- **Restrained hierarchy:** one coherent palette per video, clear typography, generous margins, and purposeful motion only.

## 3. Ask clarifications (do not skip)

Ask in one compact batch (multiple choice where possible). If the user already specified any item, do not re-ask it:

| # | Question | Options |
|---|----------|---------|
| 1 | What is the video about? | free text — required |
| 2 | Who is it for? | developers / students / founders / general audience |
| 3 | Orientation / format? | **portrait 9:16** · landscape 16:9 · square 1:1 |
| 4 | Length? | 30s · **45s** · 60s · 90s |
| 5 | Creative direction? | **Auto** (picks a different vibe per idea) · `ink-editorial` · `brutal-poster` · `midnight-terminal` · `swiss-modern` · `neon-dusk` · `warm-zine` · `deep-blueprint` · `solar-cinema` · `mono-noir` · `cobalt-pop` |
| 6 | Voice accent & gender? | **Auto** (from vibe) · Indian Female (`priya`/`meera`) · Indian Male (`aarav`/`vikram`) · US Female (`zara`/`emma`) · US Male (`ryan`/`kabir`) · UK Female (`hollie`) · UK Male (`oliver`) |
| 7 | Any visual overrides? | Optional — only if asked: theme (`editorial-light`, `clean-dark`, `warm-paper`, `forest-ink`, `slate-blue`, `ink-paper`, `brutal-signal`, `midnight-phosphor`, `swiss-red`, `neon-dusk`, `warm-zine`, `deep-blueprint`, `solar-plum`, `mono-cinema`, `cobalt-cream`, `custom`, `none`) · frame (`clean`, `none`, `minimal`, `browser`, `cinema`, `brutal`, `print`, `terminal`) · layout (`default`, `split`) |
| 8 | Background override? | Optional: `solid` · `subtle-gradient` · `paper` · `stripes` · `dots` · `scanlines` · `blueprint` · `gradient-mesh` · `vignette` · `sunburst` · `blocks` · `none` |
| 9 | Captions, music, motion, extras? | Optional overrides — captions: `clean` · `bold` · `neon` · `minimal` · `boxed` · `off` / music: `off` · `ambient` · `beat` · `lofi` · `pulse` · `cinematic` · `chiptune` · `uplift` · `synthwave` · `acoustic` / motion: `off` · `calm` · `smooth` · `steady` · `snappy` · `hype` · `wild` / transition · color · grain · vignette · watermark · fps up to 60 |

### Creative Directions (`vibe`)

Each direction bundles palette, display/body/mono fonts, title treatment, card style, frame, backdrop, caption style, transition, music style, BPM, and default voice:

| vibe | Theme | Frame | Background | Captions | Music (BPM) | Voice |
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

`"vibe": "auto"` deterministically hashes the idea, so the same spec always reproduces the same video while different ideas get different looks and sound. Use `"vibe": "random"` with `"seed"` (or `--seed`) for explicit variety, or force a direction with `--vibe <id>`.

### Available Voices (`voice` ID or `--accent` + `--gender`)

| id | Name | Gender | Accent | Edge Neural Voice | Best for |
|----|------|--------|--------|-------------------|----------|
| `priya` | Priya | Female | Indian (`in`) | `en-IN-NeerjaExpressiveNeural` | Demos, stories, lifestyle |
| `meera` | Meera | Female | Indian (`in`) | `en-IN-NeerjaNeural` | Calm walkthroughs, tutorials |
| `aarav` | Aarav | Male | Indian (`in`) | `en-IN-PrabhatNeural` | Stories, explainers, demos |
| `vikram` | Vikram | Male | Indian (`in`) | `en-IN-PrabhatNeural` (+6%) | Fast tech reels, developer tips |
| `zara` | Zara | Female | US (`us`) | `en-US-AvaMultilingualNeural` | Hooks, opinions, demos |
| `emma` | Emma | Female | US (`us`) | `en-US-EmmaMultilingualNeural` | Clear product tours |
| `ryan` | Ryan | Male | US (`us`) | `en-US-AndrewMultilingualNeural` | Tutorials, explainers |
| `kabir` | Kabir | Male | US (`us`) | `en-US-BrianMultilingualNeural` | Casual tips |
| `hollie` | Hollie | Female | UK (`uk`) | `en-GB-HollieNeural` | Editorial, narration |
| `oliver` | Oliver | Male | UK (`uk`) | `en-GB-OliverNeural` | B2B, documentary |

You can also pass any `edge-tts` voice ID directly (e.g., `"voice": "en-IN-NeerjaExpressiveNeural"`), or use `--accent indian --gender male`.

## 4. Write the spec & run the CLI

Write the spec to `<user-project>/vidsmith-video/video-spec.json`:

```json
{
  "idea": "<topic>",
  "audience": "<who>",
  "platform": "YouTube Shorts",
  "format": "9:16",
  "lengthSec": 30,
  "vibe": "auto",
  "voice": "auto",
  "badge": false,
  "emojis": false,
  "photos": false,
  "voiceover": "auto"
}
```

Unset fields follow the resolved `vibe`. Add only what the user explicitly chose, for example:

```json
{
  "vibe": "cobalt-pop",
  "theme": "custom",
  "customTheme": { "bg": "#0d0d12", "fg": "#f4efe4", "accent": "#ff5a2a", "muted": "#a8a4b3", "surface": "#15151c", "border": "rgba(244,239,228,0.14)" },
  "frame": "browser",
  "background": "subtle-gradient",
  "captionStyle": "bold",
  "music": "uplift",
  "voice": "priya"
}
```

`project.json` records the resolved `vibe`, `theme`, `frame`, `background`, `captionStyle`, `music`, `bpm`, and `voice` so a render is reproducible.

### Project Demo Mode (Launch vs. Hackathon vs. Tutorial vs. Walkthrough)

Choose the right `mode` for what the user asked for:
- **`launch`**: Product launch pitch (`layout: "split"`, punchy headlines + `✓` feature bullets).
- **`hackathon`**: *Problem → Live Working Demo (type/upload/submit/show real result) → Architecture → Repo CTA*.
- **`tutorial`**: Step-by-step YouTube tutorial (`layout: "default"`, `frame: "none"` full-bleed so every button/input is readable, *Goal → Step 1 → Step 2 → Step 3 → Verify Output*).
- **`walkthrough`**: Full interactive app tour walking through each user flow.

**CRITICAL for `hackathon`, `tutorial`, and `walkthrough`:** Do **NOT** just scroll a landing page or click static tabs! Inspect the app's real inputs/buttons/forms (`input`, `textarea`, `button`, `input[type=file]`) and write `steps` that **actually demonstrate the product working live**:
- `type` — realistic character-by-character typing (`{ "scene": 2, "kind": "type", "target": "Ask a question", "value": "How does hybrid search work?" }`)
- `upload` — upload a real sample file (`{ "scene": 1, "kind": "upload", "value": "./sample.pdf" }`)
- `click` — click a submit/action button (`{ "scene": 2, "kind": "click", "target": "Send" }`)
- `waitFor` — wait for the real response/UI output to appear (`{ "scene": 3, "kind": "waitFor", "target": "Confidence", "value": "12000" }`)
- `highlight` — scroll to and zoom-focus on the output (`{ "scene": 3, "kind": "highlight", "target": "Sources" }`)
- `scroll` / `goto` / `press` / `wait`

```json
{
  "idea": "My App — Hackathon Live Demo",
  "mode": "hackathon",
  "format": "16:9",
  "layout": "default",
  "vibe": "auto",
  "frame": "none",
  "url": "http://localhost:5173",
  "cmd": "npm run dev",
  "steps": [
    { "kind": "click", "target": "Launch App", "scene": 1 },
    { "kind": "type", "target": "Ask a question", "value": "Summarize Q3 revenue", "scene": 2 },
    { "kind": "press", "value": "Enter", "scene": 2 },
    { "kind": "waitFor", "target": "Sources", "value": "12000", "scene": 3 },
    { "kind": "highlight", "target": "Sources", "scene": 3 }
  ],
  "scenes": [
    { "role": "Hook", "text": "Here is how My App turns raw PDFs into cited answers in seconds." },
    { "role": "Setup", "text": "Open the workspace and type any question directly into the chat." },
    { "role": "Point", "text": "Watch it retrieve chunks, rerank context, and stream a cited answer live." },
    { "role": "CTA", "text": "Clone the repo on GitHub and test it on your own files today." }
  ]
}
```

### Webpage-First Mode (`mode: "webpage"` or `cli.js page`)

When the user wants a landing-page video, website promo, or says to "make the webpage first, then turn it into the video", use the webpage-first pipeline:

- **Generate a page from an idea**: run `node <engine>/cli.js page --idea "Product — tagline" ...`. Vidsmith writes a real responsive landing page (`page/index.html`) styled by the resolved vibe, screenshots each section at the target aspect ratio, narrates the page's own copy, then adds voice, captions, music, and mastering.
- **Capture an existing page**: `node <engine>/cli.js page --url http://localhost:5173 [--cmd "npm run dev"]` or `--html path/to/index.html`. The engine extracts the page's palette, fonts, and brand, then builds the storyboard from real section screenshots (`page-hero`, `page-scroll`, `page-zoom`, `page-pan`) with `page-section` evidence.
- **From a spec**: set `"mode": "webpage"` with `"html": "..."` or `"pageUrl": "..."` (or neither to generate the page from `idea` and optional `pageContent` with `brand`, `tagline`, `headline`, `sub`, `features`, `proof`, `cta`, `ctaHeading`, `ctaBody`).
- `--all-formats` captures and renders each ratio separately so `16:9`, `9:16`, and `1:1` are composed for their frame.

### 3 Creative Directions First (brag / huashu-motion style)

Before writing `video-spec.json` for a launch or hackathon brief, you can generate 3 story-mode directions from the terminal (`node <engine>/cli.js pitch --idea "<topic>"`) and let the user pick one; `pitch` also prints the full `--vibe` library above:
1. **Beat-Locked Launch** (`mode: "launch"`, `layout: "split"`, `music: "beat"`, `bpm: 120`, `snapToBeat: true`, `transition: "halftone"`)
2. **Continuous Hackathon Proof** (`mode: "hackathon"`, `transition: "zoom-morph"`, `type`/`waitFor`/`highlight` live proof + `"stat"` card)
3. **Full-Bleed Tutorial** (`mode: "tutorial"`, `layout: "default"`, `frame: "none"`, `"terminal"` + live UI steps)

For the look and sound, choose a `vibe` (usually `"auto"` so different projects get different directions) or let the user pick from the ten directions. Do not hardcode one theme/frame/music combination across users.

### Scriptwriting & Motion Direction Rules (no generic AI copy)

- **Make its point clear on mute:** Every cut must show a visible change (`visualType`: `"terminal"`, `"diagram"`, `"stat"`, `"compare"`, `"text-mask"`, or live app `type`/`upload`/`waitFor`/`highlight`).
- **Put the best idea into the movement:** If a scene's only action is clicking through a static dashboard, rework it so an input visibly changes the output.
- **Show the useful change in the first 2 seconds:** Open on the core problem, consequence, or live result—never a generic title card alone.
- **Cut dead pauses:** Keep every scene `<= 12s` (`pace-audit` in `eval`). Transitions follow the chosen vibe (`halftone`, `flash`, `wipe`, `pan-slide`, `zoom-morph`, `shutter`, `iris`, `glitch`, `slide-up`, `curtain`, `stripe-wipe`, `fade`, `none`); override per scene with `"transition"` or globally with `--transition` only when needed.
- **Extract real specifics** from the user's repo/topic before writing lines.
- **6–14 words per scene**, spoken-word rhythm, contractions (`don't`, `it's`), active verbs.
- **Zero AI buzzwords:** never use *"unlock"*, *"seamless"*, *"game-changer"*, *"elevate"*, *"revolutionize"*, *"supercharge"*, *"delve"*, *"unleash"*, or excessive em-dashes (`—`).

Confirm the chosen direction and spec with the user, then run the engine from the terminal:

```bash
node <engine>/cli.js run <user-project>/vidsmith-video/video-spec.json --out <user-project>/vidsmith-output/<slug>
# or webpage-first:
node <engine>/cli.js page --idea "<Product — tagline>" --format 16:9 --out <user-project>/vidsmith-output/<slug>
node <engine>/cli.js page --url http://localhost:5173 --cmd "npm run dev" --format 9:16 --out <user-project>/vidsmith-output/<slug>
```

## 5. Real Evaluation (NOT a formality)

`cli.js run` automatically runs `evaluateOutput` and writes `eval.json` + `eval/frame-start.png`, `eval/frame-mid.png`, `eval/frame-end.png`. You can also run it standalone:

```bash
node <engine>/cli.js eval <user-project>/vidsmith-output/<slug>
```

Before reporting success, verify ALL of these:
1. **`video.mp4` exists and passes stream checks** (`eval.json` shows `mp4-video-stream: PASS` with matching resolution, `mp4-audio-loudness: PASS` with non-silent dB when voiceover is on).
2. **Visually inspect `eval/frame-start.png`, `eval/frame-mid.png`, and `eval/frame-end.png`** using your file/image reader — verify there is no text clipping, no overlapping captions, no AI-slop grid/glow/dots, and the user's chosen theme/frame/background is respected.
3. **Audit `eval.json` copy & visual checks** (`copy-antislop-buzzwords`, `visual-antislop-config`). If anything fails or looks off, fix the spec/code and re-render before delivering.

## 6. Deliver

Report: topic, format, resolved creative direction (`vibe`), voice (name + accent + gender), theme/frame/background/captions/music, duration, `eval.json` pass/fail summary, exact paths (`video.mp4`, `preview.png`, `script.txt`, `captions.srt`, `embed.html`), and file sizes.
