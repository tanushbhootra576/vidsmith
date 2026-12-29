# Sastra Studio

One studio instead of ten AI video tools: **brief → plan → script (checked & auto-fixed) → voice → visuals → captions → export**, plus a **browser agent** that plans web tasks and generates runnable Playwright automation (clicks, typing, screenshots, session recording).

## Run it (web studio)

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # production build
```

## Use Sastra from your coding agent (skill + engine) ⭐

This is the intended product flow: the user creates their own project, installs the
**`sastra-video` skill** into their agent (OpenCode / Claude / Antigravity), describes the
video (portrait or landscape, voice, tone…), the skill asks clarifying questions, then runs
the **CLI engine**, which delivers the finished video + script + captions into the user's project.

```powershell
# Windows — install skill everywhere + engine to ~/.sastra/engine
.\skill\install.ps1            # or: -Target opencode | claude | project
```
```bash
# macOS/Linux
./skill/install.sh all         # or opencode | claude | agents | project
```

Then in any agent session:

> "Use sastra-video: make a portrait video about 5 morning habits, female voice, for YouTube Shorts"

The skill will ask (topic, audience, platform, orientation, length, voice gender+persona,
tone, goal, captions), confirm a one-line summary, write `sastra-video/video-spec.json` into
the project, and run:

```bash
node <engine>/cli.js run sastra-video/video-spec.json --out sastra-output/<slug>
```

Engine commands (standalone use works too):

```bash
cd engine && npm install
node cli.js create    # interactive — asks all clarifications in the terminal
node cli.js create --idea "5 morning habits" --format portrait --voice zara --yes
node cli.js run example.spec.json --out ../demo-output
node cli.js voices
```

Output folder contents: `video.webm` (rendered video with **voice audio track** + captions burned in),
`voice/` (per-scene voice clips), `preview.png` (poster/QA
frame), `script.txt`, `captions.srt`, `project.json`, `plan.md`, `POSTING.md` (caption +
hashtags + checklist), `embed.html` (paste into any website page), `player.html` (standalone
watch page). Voiceover defaults to Windows built-in voices (offline; `voiceover: "elevenlabs"`
for cloud voices with a key, `"off"` for silent). Rendering uses headless Chromium via Playwright and falls back to installed
Edge/Chrome when the Chromium download isn't available. Example verified output: `demo-output/`
(score 91/100, 9:16); voiced example: `demo-voiced2/` (97/100, ≈27s, Opus audio verified).

Works instantly with zero API keys. Your project auto-saves in the browser.

## Create flow

1. **Brief** — topic, audience, goal, platform, tone. Pick the format per project: `9:16` (Shorts/Reels/TikTok), `16:9` (YouTube), `1:1` (square). Pick length 30–90s.
2. **Plan** — retention structure, pattern-interrupt placement, CTA matched to your goal, pick 1 of 6 hooks.
3. **Script** — scene-by-scene editor with a **Viral Score** (hook / retention / clarity / CTA). **Check & fix** strips fillers, rewrites weak hooks, shortens long scenes, adds a mid-video twist and a proper CTA.
4. **Voice** — 3 male + 3 female narrator personas (browser voices), speed/pitch controls, hear-any-line preview.
5. **Visuals** — per-scene themes and optional photos; captions styles (Bold Pop, Clean, Neon, Minimal) with size control.
6. **Export** — in-browser canvas render → downloadable WebM/MP4 with captions burned in, plus a pack: script `.txt`, captions `.srt`, project `.json`, posting caption with hashtags.

> Note: browser text-to-speech plays in Preview but can't be muxed into the canvas recording. Use the SRT + script pack with ElevenLabs (key slot in AI settings) for a fully voiced file.

## AI settings (optional, my recommended viral stack)

| Need | Best pick | Why |
|---|---|---|
| Scripts | **Google Gemini** (free tier) | Best free writing quality |
| Fast rewrites | **Groq** (Llama) | Fastest inference |
| Polish | OpenAI | Strongest, paid |
| Human voice | ElevenLabs | Clone-grade narration (V1.1 slot) |
| Stock footage | Pexels (free) | Real b-roll (V1.1 slot) |

Keys are stored only in your browser (`localStorage`) and sent directly to that provider. With no key, the built-in Viral Engine writes and scores scripts offline.

## Browser agent

Describe a task ("Search YouTube for X, open the first video, screenshot, record"). The agent:

- plans steps (goto / fill / click / press / wait / scroll / screenshot / record),
- previews the site in an embedded browser (some sites like YouTube block embedding — the Playwright script handles those),
- offers real **screen/tab screenshot** and **screen recording** (`.webm`),
- generates a runnable **`agent.spec.ts`** Playwright script with full-page screenshots and optional session video.

Run the generated automation:

```bash
npm i -D @playwright/test
npx playwright install chromium
npx playwright test agent.spec.ts --headed
```

## Stack

Vite + React + TypeScript + Tailwind CSS v4 · Zustand · Lucide icons · Canvas + MediaRecorder rendering · Web Speech API voices · optional Gemini/Groq/OpenAI provider calls.

## Roadmap ideas

- ElevenLabs + OpenAI TTS rendering (voiced MP4)
- Pexels footage search per scene
- Remotion-based server rendering for true MP4 + voice mux
- Direct posting (YouTube/TikTok upload) via OAuth
- AI thumbnail generator
