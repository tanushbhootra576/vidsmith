<p align="center">
  <img src="public/logo.svg" alt="Vidsmith" height="56" />
</p>

<h3 align="center">Turn any repo, live app, or idea into a mastered demo video — from one terminal command.</h3>

<p align="center">
  Script &nbsp;·&nbsp; Neural Voice &nbsp;·&nbsp; Live Playwright &amp; CLI Capture &nbsp;·&nbsp; Word-Synced Captions &nbsp;·&nbsp; <code>-14 LUFS</code> Master &nbsp;·&nbsp; Automated QA
</p>

<p align="center">
  <a href="#30-second-quick-start">Quick Start</a> &bull;
  <a href="#why-vidsmith">Why Vidsmith</a> &bull;
  <a href="#modes--visual-cards">Modes &amp; Cards</a> &bull;
  <a href="#use-with-your-coding-agent">Agent Skill</a> &bull;
  <a href="#spec--flags-reference">Spec &amp; Flags</a>
</p>

---

**Stop recording 14 takes in OBS.** Point Vidsmith at a GitHub repo, a local dev server, or a topic—it writes the script, generates neural voiceover, drives a real browser or executes real CLI commands, syncs word-level captions, masters the audio to `-14 LUFS`, and verifies the final `video.mp4` before you even open it.

No timelines. No required API keys. Works 100% locally.

---

## Why Vidsmith

| Manual Video Workflow | Vidsmith |
|---|---|
| Record screen, mess up a click, re-record | **Playwright + CLI capture** drives your app &amp; streams real terminal output deterministically |
| Export audio to TTS site, slice clips by hand | **Multi-tier voice engine** (`edge-tts` → offline `piper`/`kokoro` → SAPI) with **SHA-256 segment caching** |
| Manually time SRT subtitles | **Exact word-level WebVTT cue sync** burned in with `clean`, `bold`, `neon`, or `minimal` styling |
| Re-edit 3 times for YouTube, Reels, and X | **`--all-formats`** renders `16:9`, `9:16`, and `1:1` in one run, reusing cached voice clips |
| Notice a bad line after exporting | **`vidsmith review <out>`** opens a click-to-edit browser studio to tweak any scene &amp; re-render |
| Guess if audio/pacing is broken | **`vidsmith eval <out>`** audits streams, loudness (`-14 LUFS`), pace, and frame continuity |

---

## 30-Second Quick Start

### Install

```bash
git clone https://github.com/tanushbhootra576/vidsmith.git
cd vidsmith

npm install
cd engine && npm install && cd ..

# Free neural voices (edge-tts) + FFmpeg binary (imageio-ffmpeg)
python -m pip install edge-tts imageio-ffmpeg
```

*(If `ffmpeg` is already on your `PATH`, Vidsmith uses it automatically. For offline neural voices, install `piper` or `kokoro-tts`.)*

### 1. One-Command GitHub Repo Demo
Shallow-clone any repo, auto-detect its stack &amp; dev server, record a live walkthrough, and clean up:
```bash
npm run video -- demo --repo https://github.com/tanushbhootra576/TheSuperRAG --mode hackathon
```

### 2. Record Your Local App (`16:9` Tutorial)
```bash
npm run video -- demo \
  --url http://localhost:3456 \
  --cmd "npm run dev -- -p 3456" \
  --mode tutorial \
  --accent in --gender male \
  --format 16:9 --out vidsmith-output/tutorial
```

### 3. Render YouTube + Shorts + Square in One Shot
```bash
npm run video -- create --yes \
  --idea "5 terminal shortcuts that save hours" \
  --accent in --gender female \
  --quality 1080p --fps 60 \
  --all-formats --out vidsmith-output/shortcuts
```

### 4. Review, Tweak, and Verify
```bash
npm run video -- review vidsmith-output/tutorial   # click-to-edit scene studio in your browser
npm run video -- eval vidsmith-output/tutorial     # audit streams, loudness, pace & frames
npm run video -- pitch --idea "My Project"         # preview 3 creative directions first
```

---

## How the Pipeline Works

```
  idea / --repo / spec.json
             │
             ▼
     brain.js (script, beats, chapters, SRT)
             │
      ┌──────┴────────────────────────┐
      ▼                               ▼
  voice.js                        capture.js
  • edge-tts + VTT word cues      • Playwright live UI actions
  • piper / kokoro offline        • Real shell command stdout/stderr
  • SHA-256 cache (~/.vidsmith)   • Deterministic frame-accurate capture
      └──────┬────────────────────────┘
             ▼
     render.js + FFmpeg
     • Split/full layouts, transitions, kinetic captions, beat-sync
     • -14 LUFS audio mastering → video.mp4, video.webm, thumbnail.png
             │
             ▼
     eval.js  ──►  review.js (local click-to-edit server)
```

---

## Modes &amp; Visual Cards

Pick the storytelling format that fits your video:

- **`tutorial`** — Full-bleed `16:9` step-by-step walkthroughs. Types into inputs, uploads files, clicks buttons, waits for real responses, and highlights results.
- **`launch`** — Split-screen (`54% / 34%`) product showcase pairing your live app with kinetic headlines, staggered `✓` checklists, and beat-locked cuts.
- **`hackathon`** — *Hook → Live Working Proof → Architecture → Impact Stat → Repo CTA* in one tight cut.
- **`walkthrough`** — Guided product tour with browser chrome, custom URL bar (`displayUrl`), and callout overlays.

No UI to record? Mix **rich visual cards** directly in `spec.json`:
- `terminal` — Animated shell card (supports live command execution via `commands` or scripted lines)
- `diagram` — Node-and-arrow architecture flows
- `stat` — Animated metric &amp; impact counters
- `compare` — Before / after split comparison
- `text-mask` — Bold kinetic typography hook

---

## Voices &amp; Caching

Select by voice ID (`--voice priya`) or accent + gender (`--accent in|us|uk --gender male|female`):

| Accent | Male | Female |
|---|---|---|
| **Indian (`in`)** | `aarav`, `vikram` (`en-IN-PrabhatNeural`) | `priya` (`en-IN-NeerjaExpressiveNeural`), `meera` |
| **US (`us`)** | `ryan` (`AndrewMultilingual`), `kabir` (`BrianMultilingual`) | `zara` (`AvaMultilingual`), `emma` (`EmmaMultilingual`) |
| **UK (`uk`)** | `oliver` (`en-GB-OliverNeural`) | `hollie` (`en-GB-HollieNeural`) |

- Run `npm run video -- voices` for the full list.
- **Zero-recompute cache:** Voice clips and VTT timing cues are cached by SHA-256 (`text + voice + rate + engine`) in `~/.vidsmith/cache/voice`. Re-rendering a layout or exporting `--all-formats` skips already-synthesized scenes.
- **Offline fallback chain:** `edge-tts` → local `piper` / `kokoro` neural TTS → Windows SAPI.

---

## Use with Your Coding Agent

Install the **`vidsmith-video`** skill once so Claude Code, OpenCode, or Antigravity can inspect any codebase, write a custom `spec.json`, and render the video for you:

```powershell
# Windows
.\skill\install.ps1
```
```bash
# macOS / Linux
./skill/install.sh all
```

Then just ask your agent:
> *"Use vidsmith-video to make a 16:9 hackathon demo of this repo with an Indian male voice."*

---

## Spec &amp; Flags Reference

<details>
<summary>Example <code>spec.json</code>, CLI flags, and full output bundle</summary>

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

**CLI Flags:**
- `--format`: `16:9`, `9:16`, `1:1` (or `--all-formats` for all three)
- `--mode`: `launch`, `hackathon`, `tutorial`, `walkthrough`
- `--layout`: `default`, `split`
- `--quality` / `--fps`: `720p`, `1080p` / `30`, `60`
- `--theme`: `editorial-light`, `clean-dark`, `warm-paper`, `forest-ink`, `slate-blue`, `none`
- `--frame`: `clean`, `none`, `minimal`, `browser`
- `--bg`: `solid`, `subtle-gradient`, `none`
- `--captionStyle`: `clean`, `bold`, `neon`, `minimal`, `off`
- `--music`: `off`, `ambient`, `beat` (`--bpm 120`, `--snap-beat`)
- `--voiceover`: `auto`, `edge`, `sapi`, `elevenlabs`, `off`
- `--repo`: GitHub URL for one-command clone + auto-demo

**Output Bundle (`--out`):**
`video.mp4` (`-14 LUFS` mastered) · `video.webm` · `thumbnail.png` · `preview.png` · `captions.srt` · `script.txt` · `POSTING.md` (with YouTube chapters) · `player.html` · `embed.html` · `eval.json` · `eval/frame-*.png`

</details>

---

## Web Studio

Run the local site to use the landing page and browser studio (script writing, voice preview, captions, canvas export, and CLI-ready spec download):

```bash
npm install
npm run dev              # http://localhost:5173
```

Open `http://localhost:5173/?studio=1` to jump straight into the studio. The browser studio is local-only and never uploads your script; AI provider keys stay in `localStorage` and are sent directly from your browser to the provider you choose. Fonts are self-hosted in `public/fonts/` (see credits there).

## Development

```bash
npm test                 # 22 unit tests (node:test)
npx tsc -b               # typecheck web studio
npm run lint             # lint engine + web
npm run build            # production build of the web studio
```

See [ARCHITECTURE.md](ARCHITECTURE.md) for the module layout and pipeline data flow.

---

## License

MIT
