# Sastra

**Turn any project or prompt into a voiced MP4 walkthrough from your terminal.**

No screen recorder + TTS + subtitle tool + editor juggling. Sastra scripts the scenes, records your running app, generates voiceover, burns in captions, and exports an MP4 with an automated quality check.

Runs locally with zero API keys (`edge-tts` or Windows SAPI + Playwright + FFmpeg).

---

## Install

```bash
git clone https://github.com/tanushbhootra576/sastra.git
cd sastra

npm install
cd engine && npm install && cd ..

# Free neural voices + FFmpeg binary
python -m pip install edge-tts imageio-ffmpeg
```

---

## Quick Start

**1. Preview 3 creative angles for your project**
```bash
npm run video -- pitch --idea "My App"
```

**2. Record a live app walkthrough (16:9 MP4)**
```bash
npm run video -- demo \
  --url http://localhost:3456 \
  --cmd "npm run dev -- -p 3456" \
  --mode hackathon \
  --accent in --gender male \
  --layout split --out sastra-output/demo
```

**3. Make a 1080p60 short from a topic**
```bash
npm run video -- create --yes \
  --idea "5 terminal shortcuts that save hours" \
  --accent in --gender female \
  --bg none --frame none --quality 1080p --fps 60 \
  --format 9:16 --out sastra-output/short
```

---

## Use with your coding agent

Install the `sastra-video` skill once so Claude Code, OpenCode, or Antigravity can inspect any repo and render a walkthrough video for you:

```powershell
# Windows
.\skill\install.ps1
```
```bash
# macOS / Linux
./skill/install.sh all
```

Then ask:
> "Use sastra-video to make a 16:9 hackathon demo video of this project with an Indian male voice."

---

## Modes & Layouts

- `launch` — Split-screen product pitch with feature checklists.
- `hackathon` — Problem, live input-to-output proof, architecture, repo link.
- `tutorial` — Full-bleed step-by-step walkthrough.
- `walkthrough` — Interactive tour across your app's flows.

For live apps (`url` + `cmd`), Sastra pre-warms routes before recording so dev-server compiling frames never show up in the video, and supports `type`, `upload`, `click`, `waitFor`, `scroll`, and `highlight` spotlight zoom.

For custom scenes without a browser, `spec.json` supports `terminal`, `diagram`, `stat`, `compare`, and `text-mask` cards, plus `halftone`, `zoom-morph`, and `pan-slide` transitions.

---

## Voices

Pick `--voice <id>` or `--accent in|us|uk --gender male|female`:

| Accent | Male | Female |
|---|---|---|
| Indian (`in`) | `aarav`, `vikram` | `priya`, `meera` |
| US (`us`) | `ryan`, `kabir` | `zara`, `emma` |
| UK (`uk`) | `oliver` | `hollie` |

Run `npm run video -- voices` to see the full list.

---

## Commands & Flags

```bash
npm run video -- create                 # interactive wizard
npm run video -- demo --url <url>       # record & narrate live app
npm run video -- run <spec.json>        # render from spec file
npm run video -- pitch --idea "..."     # 3 creative directions
npm run video -- eval <output-dir>      # verify streams, loudness, pace & frames
npm run video -- voices                 # list voices
```

<details>
<summary>All customization flags & output files</summary>

**Flags:**
- `--format`: `9:16`, `16:9`, `1:1`
- `--mode`: `launch`, `hackathon`, `tutorial`, `walkthrough`
- `--layout`: `default`, `split`
- `--quality` / `--fps`: `720p`, `1080p` / `30`, `60`
- `--theme`: `editorial-light`, `clean-dark`, `warm-paper`, `forest-ink`, `slate-blue`, `none`
- `--frame`: `clean`, `none`, `minimal`, `browser`
- `--bg`: `solid`, `subtle-gradient`, `none`
- `--captionStyle`: `clean`, `bold`, `neon`, `minimal`, `off`
- `--music`: `off`, `ambient`, `beat` (`--bpm 120`, `--snap-beat`)
- `--voiceover`: `auto`, `edge`, `sapi`, `elevenlabs`, `off`

**Output folder (`--out`):**
`video.mp4` · `video.webm` · `thumbnail.png` · `preview.png` · `captions.srt` · `script.txt` · `POSTING.md` · `player.html` · `embed.html` · `eval.json` · `eval/frame-*.png`

</details>

---

## Development

```bash
npm test                 # 16 unit tests (node:test)
npx oxlint engine/       # lint engine
npm run build            # build optional web studio
```

See [ARCHITECTURE.md](ARCHITECTURE.md) for how the modules fit together.

---

## License

MIT
