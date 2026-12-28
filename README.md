# Sastra

**One terminal command to script, voice, record, caption, and ship product walkthroughs & short videos—free, local, zero API keys.**

Stop stitching together screen recorders, TTS websites, caption tools, and video editors. Point Sastra at your running app (or give it an idea), pick a voice and layout, and get a ready-to-post **`.mp4`** + **`eval.json`** in one shot.

---

## What It Actually Does

- **Records your real app** — pre-warms routes before capture (no `Compiling...` frames), scrolls to exact sections, clicks buttons, and tracks cursor + focus zoom.
- **Speaks like a human** — 10 built-in **Indian, US & UK (Male/Female)** neural voices via `edge-tts`, with automatic offline Windows SAPI fallback.
- **No AI-slop templates** — you pick the layout (`split` side-by-side or `default`), theme (`editorial-light`, `clean-dark`, `customTheme`, or pure `#000000`), frame (`none`, `clean`, `minimal`, `browser`), and captions.
- **Actually evaluates the output** — verifies H.264/AAC streams, measures audio loudness (`dB`), checks for buzzwords/em-dashes, and extracts `start`/`mid`/`end` frames so broken renders fail fast.

---

## 30-Second Setup

```bash
npm install
cd engine && npm install && cd ..

# Free neural voices + MP4 export
python -m pip install edge-tts imageio-ffmpeg
```

---

## Run It

### 1. Live Product Walkthrough (Split-Screen or Full-Bleed)
```bash
npm run video -- demo \
  --url http://localhost:3456 \
  --cmd "npm run dev -- -p 3456" \
  --idea "My App Walkthrough" \
  --accent in --gender male \
  --layout split --theme editorial-light \
  --format 16:9 --out sastra-output/demo
```

### 2. Quick Short Video (No App Needed)
```bash
npm run video -- create --yes \
  --idea "5 terminal shortcuts that save hours" \
  --accent in --gender female \
  --bg none --frame none --format 9:16 \
  --out sastra-output/short
```

### 3. Interactive Mode / Custom Spec / Eval
```bash
npm run video -- create                           # interactive Q&A
npm run video -- run path/to/spec.json --out out  # run custom spec
npm run video -- eval out                         # audit MP4 + extract frames
npm run video -- voices                           # list all 10 voices
```

---

## Voices (`--voice` or `--accent` + `--gender`)

| Accent | Male | Female |
|---|---|---|
| **Indian (`in`)** | `aarav` · `vikram` (`en-IN-PrabhatNeural`) | `priya` (`en-IN-NeerjaExpressiveNeural`) · `meera` |
| **US (`us`)** | `ryan` (`AndrewMultilingual`) · `kabir` (`BrianMultilingual`) | `zara` (`AvaMultilingual`) · `emma` (`EmmaMultilingual`) |
| **UK (`uk`)** | `oliver` (`en-GB-OliverNeural`) | `hollie` (`en-GB-HollieNeural`) |

---

## Use Inside Your Coding Agent (`sastra-video` Skill)

Install once so Claude Code, OpenCode, or Antigravity can generate videos inside any project:

```powershell
.\skill\install.ps1   # Windows
./skill/install.sh all # macOS / Linux
```

Then just ask:
> *"Use sastra-video to make a 16:9 MP4 walkthrough of my project with an Indian male voice."*

---

## Clean Structure

```text
sastra/
├── engine/      # Terminal CLI: cli, brain, capture, voice, render, edit, eval
├── skill/       # sastra-video agent skill & cross-platform installers
├── .opencode/   # Project-local OpenCode skill copy
├── src/         # Optional React + Vite Web Studio UI
├── cli-tool/    # Standalone session recorder CLI
└── release/     # Packaged distribution bundles
```
