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
node engine/cli.js run video-spec.json --out vidsmith-output/my-video
node engine/cli.js demo --repo https://github.com/user/repo --mode hackathon
node engine/cli.js review vidsmith-output/my-video
node engine/cli.js eval vidsmith-output/my-video
node engine/cli.js voices
```

## Agent skill usage

Install the skill with the repo installers (`skill/install.ps1` on Windows or `skill/install.sh all` on macOS/Linux), or copy `skill/vidsmith-video/` into your agent's skills directory. Then ask:

> "Use vidsmith-video: make a 45 second portrait launch video about 5 terminal shortcuts, Indian female voice, editorial light theme, for YouTube Shorts."

See the repository root README and ARCHITECTURE.md for the full spec reference, modes, voices, and output bundle.

## License

MIT
