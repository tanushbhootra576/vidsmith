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

## Output

- Format: 16:9, 1280×720, 30 fps
- Duration: ~41 seconds
- Voice: Zara (US English, neural `edge-tts`)
- Theme: Vidsmith Ink (custom dark palette)
- Music: synthesized ambient bed
- Audio master: -14 LUFS / -1 dBTP (`eval.json` in the output folder)
- Visual cards: `text-mask`, `terminal`, `diagram`, `stat`, `compare`
