<div align="center">

# Sastra

**One CLI command to script, voice, record, caption, evaluate, and ship product walkthroughs & short videos.**

*Local-first · Zero required API keys · Free neural voices · H.264/AAC MP4 output*

[![Node](https://img.shields.io/badge/node-%3E%3D20-111111?style=flat-square)](https://nodejs.org/)
[![License](https://img.shields.io/badge/license-MIT-2563EB?style=flat-square)](#license)
[![TTS](https://img.shields.io/badge/voice-edge--tts%20%7C%20SAPI-10b981?style=flat-square)](#voices)
[![Capture](https://img.shields.io/badge/capture-Playwright%20%2B%20FFmpeg-EF4444?style=flat-square)](#features)

[Quick Start](#quick-start) · [Why Sastra](#why-sastra) · [Features](#features) · [Walkthrough Spec](#walkthrough-spec) · [CLI Reference](#cli-reference) · [Voices](#voices) · [Agent Skill](#agent-skill)

</div>

---

## Why Sastra

Shipping a 45-second product demo or hackathon pitch usually means juggling five tools: a screen recorder, a TTS generator, a subtitle editor, a video editor, and manual exports.

**Sastra replaces that entire chain with a single terminal command.** Point it at your running app (or give it a topic), choose your voice accent and layout, and get a ready-to-upload **`video.mp4`**, **`captions.srt`**, **`player.html`**, and an automated **`eval.json`** audit.

---

## Features

- **4 Video Modes (`--mode`)** — `launch` (split-screen pitch), `hackathon` (problem → live working demo → architecture → repo), `tutorial` (full-bleed step-by-step hands-on YouTube guide), and `walkthrough` (interactive app tour).
- **Hands-On Live App Capture** — Pre-warms Next.js/Vite routes before recording starts so you never capture `Compiling...` spinners or blank white frames. Supports realistic character-by-character `type`, file `upload`, `click`, `waitFor` API/UI responses, element-targeted `scroll`, and `highlight` zoom-focus.
- **Split-Screen & Full-Bleed Layouts** — Choose `split` (alternating 54%/34% live app + kinetic headline and staggered `✓` checklist) or `default` (centered full-bleed or framed capture). You control the theme, frame, background, and captions—no forced templates.
- **10 Built-in Voices (Indian, US & UK — Male & Female)** — Free Microsoft neural voices via `edge-tts` with automatic retry, tech-term pronunciation smoothing, and offline Windows SAPI fallback.
- **Universal MP4 Output** — Composites via headless Chromium (`MediaRecorder` + Web Audio) and exports H.264/AAC `video.mp4` via `ffmpeg`.
- **Built-in Automated Evaluator (`eval`)** — Verifies MP4 video/audio streams, measures audio loudness (`volumedetect` dB), checks copy for AI buzzwords/em-dashes, and extracts `start`, `mid`, and `end` PNG frames for inspection.
- **Coding Agent Skill (`sastra-video`)** — Drop-in skill for Claude Code, OpenCode, and Antigravity so your coding agent can inspect a repo and generate a walkthrough video directly from the terminal.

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

**Record a live web app walkthrough (16:9 MP4, split-screen, Indian Male voice):**
```bash
npm run video -- demo \
  --url http://localhost:3456 \
  --cmd "npm run dev -- -p 3456" \
  --idea "My App — Live Walkthrough" \
  --accent in --gender male \
  --layout split --theme editorial-light \
  --format 16:9 --out sastra-output/demo
```

**Generate a short video from a prompt (9:16 MP4, Indian Female voice, pure black background):**
```bash
npm run video -- create --yes \
  --idea "5 terminal shortcuts that save hours" \
  --accent in --gender female \
  --bg none --frame none --format 9:16 \
  --out sastra-output/short
```

---

## Walkthrough Spec

For full control over every beat, pass a `spec.json` to `npm run video -- run spec.json --out sastra-output/out`:

```json
{
  "idea": "TheSuperRAG: Stateless, Self-Healing RAG",
  "format": "16:9",
  "layout": "split",
  "voice": "aarav",
  "theme": "editorial-light",
  "customTheme": {
    "bg": "#F9FAFB",
    "surface": "#FFFFFF",
    "fg": "#111111",
    "accent": "#2563EB",
    "muted": "#52525B",
    "border": "#111111"
  },
  "frame": "minimal",
  "captionStyle": "clean",
  "music": "off",
  "displayUrl": "github.com/you/your-repo",
  "url": "http://localhost:3456",
  "cmd": "npm run dev -- -p 3456",
  "steps": [
    { "scene": 1, "kind": "wait", "value": "1200" },
    { "scene": 2, "kind": "scroll", "target": "Hybrid Search" },
    { "scene": 3, "kind": "click", "target": "Launch App" },
    { "scene": 4, "kind": "goto", "target": "http://localhost:3456/docs" }
  ],
  "scenes": [
    {
      "role": "Hook",
      "text": "Most RAG backends store your files on disk and still hallucinate."
    },
    {
      "role": "Setup",
      "side": "left",
      "eyebrow": "ZERO SERVER STORAGE",
      "headline": "Talk to your data.",
      "accentColor": "#2563EB",
      "bullets": ["Client IndexedDB storage", "In-memory Qdrant vectors", "FastEmbed ONNX runtime"],
      "text": "SuperRAG keeps documents in browser IndexedDB while Qdrant runs statelessly in memory."
    }
  ]
}
```

---

## CLI Reference

| Command | Description |
|---|---|
| `npm run video -- create` | Interactive wizard (topic, format, voice, theme, frame, background, layout) |
| `npm run video -- demo --url <url>` | Record & narrate a live web app (`--cmd` auto-starts/stops dev server) |
| `npm run video -- run <spec.json>` | Render from a custom spec file |
| `npm run video -- eval <dir>` | Audit MP4 streams, audio loudness (`dB`), copy quality, and extract frames |
| `npm run video -- voices` | List all available Indian, US, and UK voices |

### Customization Flags

| Flag | Options | Default |
|---|---|---|
| `--format` | `9:16`, `16:9`, `1:1` | `9:16` |
| `--mode` | `launch`, `hackathon`, `tutorial`, `walkthrough` | `launch` |
| `--layout` | `default`, `split` | `default` |
| `--theme` | `editorial-light`, `clean-dark`, `warm-paper`, `forest-ink`, `slate-blue`, `none` | `editorial-light` |
| `--frame` | `clean`, `none`, `minimal`, `browser` | `clean` |
| `--bg` | `solid`, `subtle-gradient`, `none` | `solid` |
| `--captionStyle` | `clean`, `bold`, `neon`, `minimal`, `off` | `clean` |
| `--music` | `off`, `ambient` | `off` |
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
> *"Use sastra-video to create a 16:9 MP4 walkthrough of this project with an Indian male voice and split-screen layout."*

---

## Output Bundle

Every run outputs a self-contained folder:

- `video.mp4` (H.264/AAC) & `video.webm`
- `preview.png` (poster frame)
- `voice/` (per-scene `.mp3` / `.wav` clips)
- `script.txt`, `captions.srt`, `plan.md`, `POSTING.md`, `project.json`
- `embed.html`, `player.html`
- `eval/` (`frame-start.png`, `frame-mid.png`, `frame-end.png`) + `eval.json`

---

## Project Structure

```text
sastra/
├── engine/         # Core terminal CLI (cli, brain, capture, voice, render, edit, eval)
├── skill/          # sastra-video agent skill + Windows/macOS/Linux installers
├── .opencode/      # Project-local OpenCode skill copy
├── src/            # Optional React + Vite + Tailwind CSS v4 Web Studio
├── cli-tool/       # Standalone session recorder CLI package
└── release/        # Packaged distribution archives
```

---

## Contributing

Contributions, bug reports, and new themes/voice adapters are welcome:

1. Fork the repository and create a feature branch.
2. Run syntax & lint checks before submitting:
   ```bash
   npm run lint
   node --check engine/cli.js
   ```
3. Open a pull request describing what changed and include a sample `eval.json` if modifying rendering or capture.

---

## License

MIT
