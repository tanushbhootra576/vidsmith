# Examples

Copy-ready Vidsmith specs and the source for the demo video shown in the README and on the [product site](../site).

| File | What it shows |
|---|---|
| [`vidsmith-demo.json`](vidsmith-demo.json) | Full 16:9 launch-style demo with custom theme, `text-mask`, `terminal`, `diagram`, `stat`, and `compare` cards. This is the video embedded in the README and landing page. |
| [`short.json`](short.json) | Minimal 9:16 short-form spec generated from a one-line idea. |
| [`product-launch.json`](product-launch.json) | Square 1:1 launch promo with custom scenes, rich visual cards, evidence notes, and auto creative direction. |

## Run an example

```bash
npm run video -- run examples/product-launch.json --out vidsmith-output/product-launch
```

Pass `--no-learn` when you need a repeatable direction/variant selection:

```bash
npm run video -- run examples/vidsmith-demo.json --no-learn --out vidsmith-output/vidsmith-demo
```

## Reproduce the README demo

The demo shown in the README and product site is rendered by Vidsmith itself from [`vidsmith-demo.json`](vidsmith-demo.json):

```bash
npm run video -- run examples/vidsmith-demo.json --out vidsmith-output/vidsmith-demo

cp vidsmith-output/vidsmith-demo/video.mp4 site/public/demo/vidsmith-demo.mp4
cp vidsmith-output/vidsmith-demo/thumbnail.png site/public/demo/poster.png
```

The reference demo was rendered with:

- Format: 16:9, 1280x720, 30 fps
- Duration: ~41 seconds
- Voice: Zara (US English, neural `edge-tts`)
- Theme: Vidsmith Ink (custom dark palette override)
- Music: synthesized ambient bed
- Audio master: -14 LUFS / -1 dBTP (`eval.json` in the output folder)
- Visual cards: `text-mask`, `terminal`, `diagram`, `stat`, `compare`

## Webpage-first variant

Build a landing page first, then turn that actual page into the video (section screenshots plus narration from the page copy):

```bash
npm run video -- page --idea "Vidsmith - repo to finished short video" --vibe midnight-terminal --format 16:9 --out vidsmith-output/vidsmith-page
```

Outputs include `page/index.html`, `page.json`, and `page-shots/section-*.png` alongside the usual video bundle.
