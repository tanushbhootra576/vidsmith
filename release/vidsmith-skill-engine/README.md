# Vidsmith Skill + Engine

Portable copy of the Vidsmith terminal video pipeline and the `vidsmith-video` agent skill. Copy this folder anywhere and point your coding agent at `skill/vidsmith-video/SKILL.md`; the engine in `engine/` is the same byte-for-byte source as the repository root `engine/`.

## Requirements

- Node.js 20+
- `cd engine && npm install` (Playwright for live app capture)
- FFmpeg on `PATH` or `pip install imageio-ffmpeg`
- Optional neural voices: `pip install edge-tts` (falls back to Piper/Kokoro/Windows SAPI)

## Terminal usage

```bash
node engine/cli.js create --yes --idea "5 terminal shortcuts that save hours" --format portrait --voice priya
node engine/cli.js page --idea "Nimbus - analytics that ship themselves" --format 16:9
node engine/cli.js page --url http://localhost:5173 --format 9:16
node engine/cli.js page --html public/index.html --vibe swiss-modern
node engine/cli.js run video-spec.json --out vidsmith-output/my-video
node engine/cli.js demo --repo https://github.com/user/repo --mode hackathon
node engine/cli.js review vidsmith-output/my-video
node engine/cli.js eval vidsmith-output/my-video
node engine/cli.js critique vidsmith-output/my-video
node engine/cli.js refine vidsmith-output/my-video --rounds 2
node engine/cli.js learn
node engine/cli.js voices
```

Every render picks a creative direction and design variant, auto-critiques and refines weak scenes, and records the outcome in `~/.vidsmith/learning.json` (override or disable with `--ledger FILE`, `VIDSMITH_LEDGER_PATH`, or `--no-learn`).

## Agent skill usage

Install the skill with the repo installers (`skill/install.ps1` on Windows or `skill/install.sh all` on macOS/Linux), or copy `skill/vidsmith-video/` into your agent's skills directory. Then ask:

> "Use vidsmith-video: make a 45 second portrait launch video about 5 terminal shortcuts, Indian female voice, editorial light theme, for YouTube Shorts."

See the repository root README, `docs/ARCHITECTURE.md`, and `examples/` for the full spec reference, modes, voices, and output bundle.

## License

MIT
