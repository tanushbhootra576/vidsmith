# Demo video

The README and landing page video is rendered by Vidsmith itself from [`spec.json`](spec.json).

## Reproduce

```bash
npm run video -- run docs/demo/spec.json --out vidsmith-output/vidsmith-demo
```

Then copy the outputs into the web app's public assets:

```bash
cp vidsmith-output/vidsmith-demo/video.mp4 public/demo/vidsmith-demo.mp4
cp vidsmith-output/vidsmith-demo/thumbnail.png public/demo/poster.png
```

## Webpage-first variant

To build a landing page first and turn that actual page into the video (screenshots of each section plus narration from the page copy):

```bash
npm run video -- page --idea "Vidsmith — repo to finished short video" --vibe midnight-terminal --format 16:9 --out vidsmith-output/vidsmith-page
```

Outputs include `page/index.html`, `page.json`, and `page-shots/section-*.png` alongside the usual video bundle.

## Output

- Format: 16:9, 1280×720, 30 fps
- Duration: ~41 seconds
- Voice: Zara (US English, neural `edge-tts`)
- Theme: Vidsmith Ink (custom dark palette override)
- Music: synthesized ambient bed
- Creative direction: `vibe: "auto"` resolves from the idea (`midnight-terminal` currently); the explicit theme/frame/background/captions/music in `spec.json` override the direction defaults
- Audio master: -14 LUFS / -1 dBTP (`eval.json` in the output folder)
- Visual cards: `text-mask`, `terminal`, `diagram`, `stat`, `compare`
