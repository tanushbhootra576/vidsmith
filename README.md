# Sastra Studio

Terminal-first AI video engine, agent skill, and web studio: **brief -> plan -> script -> voiceover -> live app walkthrough -> captions -> MP4 export -> automated eval**.

Works 100% free with zero required API keys, using Microsoft neural voices (`edge-tts` with Windows SAPI fallback), Playwright route-warmed screen capture, and `ffmpeg` for H.264/AAC `.mp4` output.

---

## Quick Start (Terminal CLI)

```bash
# Install root & engine dependencies
npm install
cd engine && npm install && cd ..

# Optional (free): natural neural voices + MP4 encoding
python -m pip install edge-tts imageio-ffmpeg
```

### Generate a Video from the Terminal

```bash
# 1. Interactive mode (asks topic, orientation, voice, theme, frame, background, layout)
npm run video -- create

# 2. Non-interactive short video (9:16, Indian Female voice, pure black background)
npm run video -- create --yes --idea "5 terminal shortcuts that save hours" --accent in --gender female --bg none --frame none --format 9:16 --out sastra-output/my-short

# 3. Record & narrate a live web app in 16:9 MP4 (Indian Male voice, split-screen or full-bleed)
npm run video -- demo --url http://localhost:5173 --cmd "npm run dev" --idea "My App Walkthrough" --accent in --gender male --theme editorial-light --layout split --format 16:9 --out sastra-output/my-demo

# 4. Run from a custom spec JSON
npm run video -- run engine/example.spec.json --out sastra-output/example

# 5. Evaluate any rendered output (streams, loudness, copy checks, PNG frames)
npm run video -- eval sastra-output/my-demo

# 6. List available voices
npm run video -- voices
```

---

## Voices (Indian, US, UK — Male & Female)

Select by `--voice <id>` or `--accent in|us|uk --gender male|female`:

| ID | Name | Gender | Accent | `edge-tts` Neural Voice |
|---|---|---|---|---|
| `aarav` | Aarav | Male | Indian English | `en-IN-PrabhatNeural` |
| `vikram` | Vikram | Male | Indian English | `en-IN-PrabhatNeural` |
| `priya` | Priya | Female | Indian English | `en-IN-NeerjaExpressiveNeural` |
| `meera` | Meera | Female | Indian English | `en-IN-NeerjaNeural` |
| `ryan` | Ryan | Male | US English | `en-US-AndrewMultilingualNeural` |
| `kabir` | Kabir | Male | US English | `en-US-BrianMultilingualNeural` |
| `zara` | Zara | Female | US English | `en-US-AvaMultilingualNeural` |
| `emma` | Emma | Female | US English | `en-US-EmmaMultilingualNeural` |
| `oliver` | Oliver | Male | UK English | `en-GB-OliverNeural` |
| `hollie` | Hollie | Female | UK English | `en-GB-HollieNeural` |

Voiceover modes (`--voiceover`):
- `auto` (default): tries `edge-tts` first (with retry & tech pronunciation smoothing), falls back to Windows SAPI (`Zira` / `David`) if offline.
- `edge`: forces `edge-tts`.
- `sapi`: forces Windows built-in voices.
- `elevenlabs`: cloud voices (`ELEVENLABS_API_KEY`).
- `off`: silent with captions only.

---

## Design, Layout & Walkthrough Controls

You control every visual layer—no forced bezels, grids, or backgrounds:

- `--format`: `9:16` (portrait), `16:9` (landscape), `1:1` (square)
- `--layout`: `default` (centered) or `split` (54%/34% alternating side-by-side live screen + kinetic headline & `✓` checklist bullets)
- `--theme`: `editorial-light`, `clean-dark`, `warm-paper`, `forest-ink`, `slate-blue`, `none`, or `customTheme` in spec JSON
- `--frame`: `none` (full-bleed), `clean`, `minimal`, `browser`
- `--bg`: `solid`, `subtle-gradient`, `none` (pure `#000000`)
- `--captionStyle`: `clean`, `bold`, `neon`, `minimal`, `off`
- `--music`: `off` (default, zero background noise) or `ambient`
- `--badge` / `--emojis`: `true` / `false`

In live-app specs (`url` + `cmd`), `capture.js` pre-warms routes before recording (eliminating dev-server compiling frames) and supports scene-synced `steps` (`wait`, `scroll` by pixels or target text, `click`, `goto`, `fill`, `press`).

---

## Use as an Agent Skill (`sastra-video`)

Install the skill into OpenCode, Claude Code, or Antigravity and copy the engine to `~/.sastra/engine`:

```powershell
# Windows
.\skill\install.ps1
```
```bash
# macOS / Linux
./skill/install.sh all
```

Then ask your agent:
> "Use sastra-video to make a 16:9 MP4 walkthrough video of my project with an Indian male voice."

---

## Output Bundle

Every run writes a self-contained folder:
- `video.mp4` (H.264 + AAC when `ffmpeg` is available) and `video.webm`
- `preview.png` (poster frame)
- `voice/` (per-scene `.mp3` / `.wav` clips)
- `script.txt`, `captions.srt`, `plan.md`, `POSTING.md`, `project.json`
- `embed.html`, `player.html`
- `eval/` (`frame-start.png`, `frame-mid.png`, `frame-end.png`) + `eval.json`

---

## Project Structure

```text
sastra/
├── engine/                 # Terminal CLI, script brain, Playwright capture, voiceover, renderer, FFmpeg muxer & eval
│   ├── cli.js              # Entrypoint: create | demo | run | voices | eval
│   ├── brain.js            # Script planning, hooks, scoring, SRT, voice & theme definitions
│   ├── capture.js          # Playwright live app screen recorder (route warmup + scene-synced steps)
│   ├── voice.js / voice.ps1# edge-tts, Windows SAPI, ElevenLabs & audio duration measurement
│   ├── render.js           # Headless Chromium compositor (default & split-screen motion, captions, Web Audio)
│   ├── edit.js             # FFmpeg MP4 muxing & audio/video stream helpers
│   └── eval.js             # Automated MP4 stream, loudness, copy & frame extraction evaluator
├── skill/                  # sastra-video agent skill & cross-platform installers
├── .opencode/skills/       # Project-local OpenCode skill copy
├── src/                    # Optional React + Vite + Tailwind v4 Web Studio UI
├── cli-tool/               # Standalone session recorder CLI package
├── release/                # Packaged release distributions
├── demo-output*/           # Sample generated video outputs
└── package.json            # Root scripts (dev, build, lint, video)
```

---

## Web Studio (Optional UI)

```bash
npm run dev        # http://localhost:5173
npm run build      # production build
npm run lint       # oxlint check
```
