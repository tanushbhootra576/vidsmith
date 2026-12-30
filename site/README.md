# Vidsmith site

The product landing page for [Vidsmith](https://github.com/tanushbhootra576/vidsmith). It is a single-page React + Vite + TypeScript + Tailwind CSS v4 app; the video engine itself lives in [`../engine`](../engine) and is terminal-only.

## Develop

```bash
npm install
npm run dev
```

## Checks

```bash
npm run typecheck
npm run lint
npm run build
```

From the repository root, the same commands are available through `npm run typecheck`, `npm run lint`, and `npm run build`.

## Assets

- `public/demo/vidsmith-demo.mp4` and `public/demo/poster.png`: demo video rendered by Vidsmith. See [`../examples/README.md`](../examples/README.md) to reproduce them.
- `public/fonts/`: self-hosted Bricolage Grotesque, Instrument Serif, and JetBrains Mono.
- `public/logo.svg`, `public/favicon.svg`, `public/icons.svg`: brand assets.
