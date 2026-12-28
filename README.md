<div align="center">

# Sastra

**One CLI command to pitch, script, voice, record, caption, master, and verify product walkthroughs & launch videos.**

*Local-first · Zero required API keys · Free neural voices · 1080p60 deterministic MP4 · -14 LUFS audio*

[![Node](https://img.shields.io/badge/node-%3E%3D20-111111?style=flat-square)](https://nodejs.org/)
[![License](https://img.shields.io/badge/license-MIT-2563EB?style=flat-square)](#license)
[![TTS](https://img.shields.io/badge/voice-edge--tts%20%7C%20SAPI-10b981?style=flat-square)](#voices)
[![Capture](https://img.shields.io/badge/capture-Playwright%20%2B%20FFmpeg-EF4444?style=flat-square)](#features)

[Quick Start](#quick-start) · [Why Sastra](#why-sastra) · [Features](#features) · [Walkthrough Spec](#walkthrough-spec) · [CLI Reference](#cli-reference) · [Voices](#voices) · [Agent Skill](#agent-skill) · [Contributing](#contributing)

</div>

---

## Why Sastra

Shipping a 45-second product demo, hackathon pitch, or YouTube tutorial usually means stitching together five tools: a screen recorder, a TTS site, a subtitle tool, a video editor, and manual audio leveling.

**Sastra replaces that chain with a single terminal pipeline.** Point it at your running app (or give it a brief), pick a creative direction, voice accent, and layout, and get a ready-to-publish **`video.mp4`**, **`thumbnail.png`**, **`captions.srt`**, YouTube chapters in **`POSTING.md`**, and an automated **`eval.json`** audit.

---

## Features

- **3 Creative Directions (`pitch`) & 4 Video Modes (`--mode`)** — Run `pitch` to preview 3 distinct angles before rendering, then build in `launch` (split-screen pitch), `hackathon` (problem → live working proof → architecture → repo), `tutorial` (full-bleed step-by-step guide), or `walkthrough` (interactive app tour).
- **Hands-On Live App Capture** — Pre-warms Next.js/Vite routes before recording starts (no `Compiling...` spinners or blank white frames). Supports character-by-character `type`, file `upload`, `click`, `waitFor` API/UI responses, element-targeted `scroll`, and bounding-box `highlight` **spotlight dimming + focus zoom**.
- **Rich Visual Cards & Continuous Transitions** — Mix live browser captures with data-driven `terminal`, `diagram`, `stat`, `compare`, and `text-mask` scenes, connected by `halftone`, `zoom-morph`, and `pan-slide` transitions and a carried geometric motif.
- **Deterministic 1080p / 60fps MP4 & `-14 LUFS` Audio Mastering** — Frame-stepped JPEG pipe to FFmpeg (`renderVideoDeterministic`) for zero-drop 1080p60 graphic renders, `loudnorm=I=-14:TP=-1:LRA=11` audio mastering, optional `spec.logo`, `thumbnail.png` export, and `spec.musicTrack` auto-ducking.
- **Beat-Locked Rhythm (`--bpm`, `--snap-beat`, `--music beat`)** — Snap scene durations to musical bars and synthesize a clean beat-locked score synced to your cuts.
- **10 Built-in Voices (Indian, US & UK — Male & Female)** — Free Microsoft neural voices via `edge-tts` with retry + tech-term pronunciation smoothing and offline Windows SAPI fallback.
- **Automated Evaluator (`eval`)** — Verifies H.264/AAC streams, measures loudness (`dB`), runs pace (`<= 12s`) and boundary continuity audits, flags AI-slop buzzwords/em-dashes, and extracts `start`/`mid`/`end` inspection frames.

---

## Quick Start

### 1. Clone & Install

```bash
git clone https://github.com/tanushbhootra576/sastra.git
cd sastra

npm install
cd engine && npm install && cd ..
```

### 2. Install Free Voice & MP4 Dependencies

```bash
# Free neural voices (edge-tts) + bundled FFmpeg binary (imageio-ffmpeg)
python -m pip install edge-tts imageio-ffmpeg
```

*(If `ffmpeg` is already on your `PATH`, Sastra detects and uses it automatically.)*

### 3. Generate Your First Video

**Preview 3 creative directions for your project:**
```bash
npm run video -- pitch --idea "My App"
```

**Record a live web app walkthrough (16:9 MP4, split-screen, Indian Male voice):**
```bash
npm run video -- demo \
  --url http://localhost:3456 \
  --cmd "npm run dev -- -p 3456" \
  --mode hackathon \
  --idea "My App — Live Demo" \
  --accent in --gender male \
  --layout split --theme editorial-light \
  --format 16:9 --out sastra-output/demo
```

**Generate a 1080p60 short video from a prompt (Indian Female voice, pure black background):**
```bash
npm run video -- create --yes \
  --idea "5 terminal shortcuts that save hours" \
  --accent in --gender female \
  --bg none --frame none --quality 1080p --fps 60 \
  --format 9:16 --out sastra-output/short
```

---

## Walkthrough Spec

For full control over scenes, visual cards, transitions, branding, and interactive Playwright steps, pass a `spec.json` to `npm run video -- run spec.json --out sastra-output/out`:

```json
{
  "idea": "TheSuperRAG: Stateless, Self-Healing RAG",
  "mode": "hackathon",
  "format": "16:9",
  "quality": "1080p",
  "fps": 60,
  "layout": "split",
  "voice": "aarav",
  "theme": "editorial-light",
  "frame": "minimal",
  "captionStyle": "clean",
  "music": "beat",
  "bpm": 120,
  "snapToBeat": true,
  "logo": "./logo.png",
  "displayUrl": "github.com/you/your-repo",
  "url": "http://localhost:3456",
  "cmd": "npm run dev -- -p 3456",
  "steps": [
    { "scene": 1, "kind": "type", "target": "Ask a question", "value": "How does hybrid search work?" },
    { "scene": 1, "kind": "press", "value": "Enter" },
    { "scene": 2, "kind": "waitFor", "target": "Sources", "value": "12000" },
    { "scene": 2, "kind": "highlight", "target": "Sources" }
  ],
  "scenes": [
    {
      "role": "Hook",
      "visualType": "text-mask",
      "headline": "STATELESS RAG",
      "transition": "halftone",
      "text": "Most RAG backends store your files on disk and still hallucinate."
    },
    {
      "role": "Point",
      "side": "left",
      "eyebrow": "LIVE QUERY",
      "headline": "Cited. Scored. Streamed.",
      "bullets": ["Client IndexedDB storage", "Hybrid dense + BM25", "Cross-encoder reranking"],
      "transition": "zoom-morph",
      "text": "Type a question and watch it stream a cited answer with confidence scores."
    },
    {
      "role": "Payoff",
      "side": "right",
      "eyebrow": "ARCHITECTURE",
      "headline": "Zero server disk.",
      "visualType": "diagram",
      "nodes": ["Browser", "FastAPI", "Qdrant", "LLM"],
      "text": "IndexedDB keeps files in your browser while Qdrant runs in memory."
    }
  ]
}
```

---

## CLI Reference

| Command | Description |
|---|---|
| `npm run video -- pitch --idea "..."` | Generate 3 distinct creative directions before rendering |
| `npm run video -- create` | Interactive wizard (topic, mode, format, voice, theme, frame, background, layout) |
| `npm run video -- demo --url <url>` | Record & narrate a live web app (`--cmd` auto-starts/stops dev server) |
| `npm run video -- run <spec.json>` | Render from a custom spec file |
| `npm run video -- eval <dir>` | Audit MP4 streams, loudness (`dB`), pace, continuity, copy, and extract frames |
| `npm run video -- voices` | List all available Indian, US, and UK voices |

### Customization Flags

| Flag | Options | Default |
|---|---|---|
| `--format` | `9:16`, `16:9`, `1:1` | `9:16` |
| `--mode` | `launch`, `hackathon`, `tutorial`, `walkthrough` | `launch` |
| `--layout` | `default`, `split` | `default` |
| `--quality` / `--fps` | `720p`, `1080p` / `30`, `60` | `720p` / `30` |
| `--theme` | `editorial-light`, `clean-dark`, `warm-paper`, `forest-ink`, `slate-blue`, `none` | `editorial-light` |
| `--frame` | `clean`, `none`, `minimal`, `browser` | `clean` |
| `--bg` | `solid`, `subtle-gradient`, `none` | `solid` |
| `--captionStyle` | `clean`, `bold`, `neon`, `minimal`, `off` | `clean` |
| `--music` | `off`, `ambient`, `beat` (or `spec.musicTrack` file with auto-ducking) | `off` |
| `--voiceover` | `auto`, `edge`, `sapi`, `elevenlabs`, `off` | `auto` |

---

## Voices

Select with `--voice <id>` or `--accent in|us|uk --gender male|female`:

| ID | Name | Gender | Accent | Neural Voice |
|---|---|---|---|---|
| `aarav` | Aarav | Male | Indian (`in`) | `en-IN-PrabhatNeural` |
| `vikram` | Vikram | Male | Indian (`in`) | `en-IN-PrabhatNeural` (+6%) |
| `priya` | Priya | Female | Indian (`in`) | `en-IN-NeerjaExpressiveNeural` |
| `meera` | Meera | Female | Indian (`in`) | `en-IN-NeerjaNeural` |
| `ryan` | Ryan | Male | US (`us`) | `en-US-AndrewMultilingualNeural` |
| `kabir` | Kabir | Male | US (`us`) | `en-US-BrianMultilingualNeural` |
| `zara` | Zara | Female | US (`us`) | `en-US-AvaMultilingualNeural` |
| `emma` | Emma | Female | US (`us`) | `en-US-EmmaMultilingualNeural` |
| `oliver` | Oliver | Male | UK (`uk`) | `en-GB-OliverNeural` |
| `hollie` | Hollie | Female | UK (`uk`) | `en-GB-HollieNeural` |

---

## Agent Skill

Install `sastra-video` globally so your coding agent can inspect any codebase and produce a walkthrough video automatically:

```powershell
# Windows
.\skill\install.ps1
```
```bash
# macOS / Linux
./skill/install.sh all
```

Prompt example in Claude Code / OpenCode / Antigravity:
> *"Use sastra-video to pitch 3 directions and create a 16:9 MP4 hackathon demo of this project with an Indian male voice."*

---

## Output Bundle

Every run outputs a self-contained folder:

- `video.mp4` (H.264/AAC, `-14 LUFS` mastered) & `video.webm`
- `thumbnail.png` & `preview.png`
- `voice/` (per-scene `.mp3` / `.wav` clips)
- `script.txt`, `captions.srt`, `plan.md`, `POSTING.md` (with YouTube chapters), `project.json`
- `embed.html`, `player.html`
- `eval/` (`frame-start.png`, `frame-mid.png`, `frame-end.png`) + `eval.json`

---

## Project Structure

```text
sastra/
├── engine/         # Core terminal CLI (cli, brain, capture, voice, render, edit, eval, test/)
├── skill/          # sastra-video agent skill + Windows/macOS/Linux installers
├── .opencode/      # Project-local OpenCode skill copy
├── src/            # Optional React + Vite + Tailwind CSS v4 Web Studio
├── cli-tool/       # Standalone session recorder CLI package
└── release/        # Packaged distribution archives
```

See [ARCHITECTURE.md](ARCHITECTURE.md) for pipeline data flow and design rules.

---

## Contributing

Contributions, bug reports, and new visual cards/voice adapters are welcome:

1. Fork the repository and create a feature branch.
2. Keep `engine/` and `release/sastra-skill-engine/engine/` synchronized (enforced by unit tests).
3. Run tests, linter, and build before opening a PR:
   ```bash
   npm test
   npx oxlint engine/
   npm run build
   ```

---

## License

MIT
