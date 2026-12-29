<p align="center">
  <img src="public/logo.svg" alt="Vidsmith" height="52" />
</p>

<p align="center">
  <strong>Programmable video studio in your terminal.</strong><br />
  Script, voice, record, caption, master, and verify any video from one command.
</p>

---

Vidsmith is a local-first video generation engine and coding-agent skill. Instead of juggling a screen recorder, a TTS website, a subtitle tool, and a video editor, you run one CLI command (or point your coding agent at a repo) and get a finished **`video.mp4`**, **`thumbnail.png`**, **`captions.srt`**, and an automated **`eval.json`** quality check.

Zero required API keys. Works with free neural voices (`edge-tts`) or offline Windows SAPI, Playwright browser automation, and FFmpeg.

---

## Use Cases

Vidsmith isn't locked to one format—pick the mode and layout that fits what you're making:

- **YouTube Tutorials & Dev Docs (`tutorial`)** — Full-bleed `16:9` step-by-step walkthroughs where Vidsmith types prompts, uploads files, clicks buttons, waits for real responses, and highlights the result.
- **Product Launches & Feature Demos (`launch`)** — Split-screen (`54% / 34%`) showcase with your live app on one side, kinetic headlines + staggered `✓` checklists on the other, and beat-locked cuts.
- **Shorts, Reels & TikTok (`9:16` / `1:1`)** — Fast-paced vertical videos with burned-in word-highlight captions, custom themes (`editorial-light`, `clean-dark`, pure `#000000`), and zero forced templates.
- **Hackathon & Investor Pitches (`hackathon`)** — *Problem → Live Working Proof → Architecture Diagram → Impact Stat → Repo CTA* in one cohesive cut.
- **CLI, Backend & Technical Explainers** — Mix animated `terminal` typing cards, `diagram` flows, `stat` counters, `compare` sliders, and `text-mask` intros when there's no browser UI to record.

---

## Install

```bash
git clone https://github.com/tanushbhootra576/vidsmith.git
cd vidsmith

npm install
cd engine && npm install && cd ..

# Free neural voices (edge-tts) + FFmpeg binary (imageio-ffmpeg)
python -m pip install edge-tts imageio-ffmpeg
```

*(If `ffmpeg` is already on your `PATH`, Vidsmith uses it automatically.)*

---

## Quick Start

### 1. Preview 3 Creative Directions
```bash
npm run video -- pitch --idea "My Project"
```

### 2. Record a Live App Walkthrough (`16:9` MP4)
```bash
npm run video -- demo \
  --url http://localhost:3456 \
  --cmd "npm run dev -- -p 3456" \
  --mode tutorial \
  --accent in --gender male \
  --format 16:9 --out vidsmith-output/tutorial
```

### 3. Generate a `1080p60` Short from a Topic (`9:16` MP4)
```bash
npm run video -- create --yes \
  --idea "5 terminal shortcuts that save hours" \
  --accent in --gender female \
  --bg none --frame none --quality 1080p --fps 60 \
  --format 9:16 --out vidsmith-output/short
```

### 4. Interactive Wizard or Custom Spec
```bash
npm run video -- create                           # interactive Q&A
npm run video -- run path/to/spec.json --out out  # full control via spec.json
npm run video -- eval out                         # verify streams, loudness, pace & frames
```

---

## Use with Your Coding Agent (`vidsmith-video`)

Install the skill once so Claude Code, OpenCode, or Antigravity can inspect any codebase and generate a video directly:

```powershell
# Windows
.\skill\install.ps1
```
```bash
# macOS / Linux
./skill/install.sh all
```

Then ask your agent:
> *"Use vidsmith-video to make a 16:9 tutorial video of this project with an Indian male voice."*

---

## Voices

Choose `--voice <id>` or `--accent in|us|uk --gender male|female`:

| Accent | Male | Female |
|---|---|---|
| Indian (`in`) | `aarav`, `vikram` (`en-IN-PrabhatNeural`) | `priya` (`en-IN-NeerjaExpressiveNeural`), `meera` |
| US (`us`) | `ryan` (`AndrewMultilingual`), `kabir` (`BrianMultilingual`) | `zara` (`AvaMultilingual`), `emma` (`EmmaMultilingual`) |
| UK (`uk`) | `oliver` (`en-GB-OliverNeural`) | `hollie` (`en-GB-HollieNeural`) |

Run `npm run video -- voices` to see the full list.

---

## Walkthrough Spec & Visual Cards

Pass a `spec.json` to combine live Playwright actions (`type`, `upload`, `click`, `waitFor`, `scroll`, `highlight`), rich visual cards (`terminal`, `diagram`, `stat`, `compare`, `text-mask`), transitions (`halftone`, `zoom-morph`, `pan-slide`), beat-locked audio (`--music beat --bpm 120 --snap-beat`), custom logo (`spec.logo`), and background music auto-ducking (`spec.musicTrack`):

<details>
<summary>Example spec.json & all customization flags</summary>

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
  "logo": "./public/favicon.svg",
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
    }
  ]
}
```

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

**Output Bundle (`--out`):**
`video.mp4` (`-14 LUFS` mastered) · `video.webm` · `thumbnail.png` · `preview.png` · `captions.srt` · `script.txt` · `POSTING.md` (with YouTube chapters) · `player.html` · `embed.html` · `eval.json` · `eval/frame-*.png`

</details>

---

## Development

```bash
npm test                 # 16 unit tests (node:test)
npx oxlint engine/       # lint engine
npm run build            # build optional web studio
```

See [ARCHITECTURE.md](ARCHITECTURE.md) for the module layout and pipeline data flow.

---

## License

MIT
