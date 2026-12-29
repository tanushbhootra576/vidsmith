import { chunkText } from './captions'
import { emojiFor, themeById } from './themes'
import { estimateSeconds } from './viral'
import type { CaptionStyleId, Scene, Theme, VideoFormat } from './types'

export interface ExportParams {
  scenes: Scene[]
  format: VideoFormat
  rate: number
  captionStyle?: CaptionStyleId
  captionScale?: number
  emojis?: boolean
  onProgress?: (pct: number) => void
}

function canvasSize(format: VideoFormat): [number, number] {
  if (format === '16:9') return [1920, 1080]
  if (format === '1:1') return [1080, 1080]
  return [1080, 1920]
}

function hashString(input: string): number {
  let h = 2166136261
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

function rng(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function withAlpha(hex: string, alpha: number): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim())
  if (!m) return hex
  const n = parseInt(m[1], 16)
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`
}

function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = text.split(/\s+/).filter(Boolean)
  const lines: string[] = []
  let line = ''
  for (const w of words) {
    const trial = line ? `${line} ${w}` : w
    if (ctx.measureText(trial).width > maxWidth && line) {
      lines.push(line)
      line = w
    } else line = trial
  }
  if (line) lines.push(line)
  return lines
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
}

/** Deterministic procedural backdrop. No network images or stock URLs. */
function drawBackdrop(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  theme: Theme,
  seed: number,
  pattern: boolean,
) {
  const rand = rng(seed)
  ctx.fillStyle = theme.bg
  ctx.fillRect(0, 0, W, H)

  // soft accent glow
  const glowX = W * (0.15 + rand() * 0.7)
  const glowY = H * (0.1 + rand() * 0.4)
  const grad = ctx.createRadialGradient(glowX, glowY, 0, glowX, glowY, Math.max(W, H) * 0.75)
  grad.addColorStop(0, withAlpha(theme.accent, pattern ? 0.38 : 0.2))
  grad.addColorStop(1, withAlpha(theme.bg, 0))
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, W, H)

  // fine grid
  const step = Math.round(W / 14)
  ctx.strokeStyle = withAlpha(theme.fg, 0.055)
  ctx.lineWidth = 1
  for (let x = step; x < W; x += step) {
    ctx.beginPath()
    ctx.moveTo(x, 0)
    ctx.lineTo(x, H)
    ctx.stroke()
  }
  for (let y = step; y < H; y += step) {
    ctx.beginPath()
    ctx.moveTo(0, y)
    ctx.lineTo(W, y)
    ctx.stroke()
  }

  if (pattern) {
    ctx.save()
    for (let i = 0; i < 7; i++) {
      const r = W * (0.09 + rand() * 0.22)
      const cx = W * (0.1 + rand() * 0.8)
      const cy = H * (0.08 + rand() * 0.84)
      ctx.beginPath()
      ctx.arc(cx, cy, r, 0, Math.PI * 2)
      ctx.fillStyle = withAlpha(i % 2 ? theme.accent : theme.fg, 0.07 + rand() * 0.08)
      ctx.fill()
    }
    ctx.restore()
  }

  // vignette
  const vig = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.2, W / 2, H / 2, Math.max(W, H) * 0.78)
  vig.addColorStop(0, 'rgba(0,0,0,0)')
  vig.addColorStop(1, 'rgba(0,0,0,0.28)')
  ctx.fillStyle = vig
  ctx.fillRect(0, 0, W, H)
}

/**
 * Renders the video on canvas in real time and records it with MediaRecorder.
 * Visual track + burned-in captions matching the live preview. Browser speech
 * cannot be muxed into a canvas recording, so this exports a silent video;
 * use the script + SRT pack (or the CLI engine) for a voiced render.
 */
export async function exportVideo({
  scenes, format, rate, captionStyle = 'bold', captionScale = 1, emojis = true, onProgress,
}: ExportParams): Promise<Blob> {
  if (!scenes.length) throw new Error('Add at least one scene before exporting.')
  const [W, H] = canvasSize(format)
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas not available')
  if (typeof MediaRecorder === 'undefined') throw new Error('MediaRecorder is not supported in this browser.')
  try { await document.fonts?.ready } catch { /* use fallback fonts */ }

  const durations = scenes.map((s) => estimateSeconds(s.text, rate))
  const total = durations.reduce((a, b) => a + b, 0)
  const size = Math.max(1, Math.round(captionScale * 100)) / 100
  const fontFamily = '"Bricolage Grotesque", "Segoe UI", system-ui, sans-serif'

  const stream = canvas.captureStream(30)
  const mime = ['video/webm;codecs=vp9', 'video/webm', 'video/mp4'].find((m) => {
    try { return MediaRecorder.isTypeSupported(m) } catch { return false }
  })
  const recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 8_000_000 })
  const parts: BlobPart[] = []
  recorder.ondataavailable = (e) => { if (e.data.size) parts.push(e.data) }
  const startedAt = performance.now()

  await new Promise<void>((resolve) => {
    recorder.start(200)
    const draw = () => {
      const elapsed = (performance.now() - startedAt) / 1000
      let offset = 0
      let activeIdx = scenes.length - 1
      let sceneStart = 0
      for (let i = 0; i < scenes.length; i++) {
        if (elapsed < offset + durations[i] || i === scenes.length - 1) {
          activeIdx = i
          sceneStart = offset
          break
        }
        offset += durations[i]
      }
      const active = scenes[activeIdx]
      const theme = themeById(active.themeId)
      const accentHex = /^#?([0-9a-f]{6})$/i.exec(theme.accent.trim())
      const accentLum = accentHex
        ? (() => { const n = parseInt(accentHex[1], 16); return ((n >> 16) & 255) * 0.299 + ((n >> 8) & 255) * 0.587 + (n & 255) * 0.114 })()
        : 0

      drawBackdrop(ctx, W, H, theme, hashString(`${active.id}:${active.visual}:${active.text}`), Boolean(active.imageSeed))

      const local = Math.max(0, elapsed - sceneStart)
      const accent = theme.accent
      const fg = theme.fg
      const muted = theme.muted

      // top meta row
      ctx.fillStyle = muted
      ctx.font = `700 ${Math.round(W * 0.026)}px ${fontFamily}`
      ctx.textAlign = 'left'
      ctx.textBaseline = 'alphabetic'
      ctx.fillText('VIDSMITH', W * 0.07, H * 0.075)
      ctx.textAlign = 'right'
      ctx.fillText(`${active.role.toUpperCase()} · ${activeIdx + 1}/${scenes.length}`, W * 0.93, H * 0.075)

      // emoji / visual glyph
      if (emojis) {
        ctx.textAlign = 'center'
        ctx.font = `${Math.round(W * 0.16)}px "Segoe UI Emoji", "Apple Color Emoji", serif`
        ctx.fillText(emojiFor(active.visual), W / 2, H * 0.33)
      }

      // headline text
      ctx.fillStyle = fg
      ctx.textAlign = 'center'
      const headSize = Math.round(W * 0.052)
      ctx.font = `800 ${headSize}px ${fontFamily}`
      const lines = wrapLines(ctx, active.text, W * 0.82).slice(0, 5)
      const lineH = headSize * 1.24
      let y = H * (emojis ? 0.44 : 0.36)
      for (const ln of lines) {
        ctx.fillText(ln, W / 2, y)
        y += lineH
      }

      // visual caption line (what to show on screen)
      ctx.fillStyle = muted
      ctx.font = `600 ${Math.round(W * 0.021)}px ${fontFamily}`
      const visualLine = wrapLines(ctx, active.visual, W * 0.72)[0] ?? ''
      if (visualLine) ctx.fillText(visualLine, W / 2, H * 0.71)

      // karaoke caption chunk
      const chunks = chunkText(active.text, 3)
      const per = durations[activeIdx] / Math.max(1, chunks.length)
      const idx = Math.min(chunks.length - 1, Math.floor(local / per))
      const caption = (chunks[idx] ?? '').toUpperCase()
      const capSize = Math.max(14, Math.round(W * 0.045 * size))
      ctx.textAlign = 'center'
      ctx.fillStyle = fg
      if (captionStyle === 'bold') {
        ctx.font = `900 ${capSize}px ${fontFamily}`
        const tw = ctx.measureText(caption).width
        const padX = W * 0.035
        const boxH = capSize * 1.55
        const boxY = H * 0.815
        ctx.fillStyle = accent
        roundRect(ctx, W / 2 - tw / 2 - padX, boxY - capSize * 1.08, tw + padX * 2, boxH, W * 0.018)
        ctx.fill()
        ctx.fillStyle = accentLum > 150 ? '#111116' : '#ffffff'
        ctx.fillText(caption, W / 2, boxY)
      } else if (captionStyle === 'clean') {
        ctx.font = `800 ${capSize}px ${fontFamily}`
        ctx.shadowColor = 'rgba(0,0,0,0.55)'
        ctx.shadowBlur = 14
        ctx.fillStyle = fg
        ctx.fillText(caption, W / 2, H * 0.83)
        ctx.shadowBlur = 0
      } else if (captionStyle === 'neon') {
        ctx.font = `900 ${capSize}px ${fontFamily}`
        ctx.shadowColor = accent
        ctx.shadowBlur = 22
        ctx.fillStyle = accent
        ctx.fillText(caption, W / 2, H * 0.83)
        ctx.shadowBlur = 0
      } else {
        // minimal
        ctx.font = `600 ${Math.round(capSize * 0.72)}px ${fontFamily}`
        const tw = ctx.measureText(caption).width
        const padX = W * 0.022
        const boxH = capSize * 1.2
        ctx.fillStyle = 'rgba(0,0,0,0.6)'
        roundRect(ctx, W / 2 - tw / 2 - padX, H * 0.805, tw + padX * 2, boxH, 8)
        ctx.fill()
        ctx.fillStyle = '#ffffff'
        ctx.fillText(caption, W / 2, H * 0.805 + boxH * 0.72)
      }

      // progress bar
      ctx.fillStyle = withAlpha(muted, 0.4)
      ctx.fillRect(0, H - H * 0.01, W, H * 0.01)
      ctx.fillStyle = accent
      ctx.fillRect(0, H - H * 0.01, W * Math.min(1, elapsed / Math.max(0.1, total)), H * 0.01)

      onProgress?.(Math.min(100, Math.round((elapsed / Math.max(0.1, total)) * 100)))
      if (elapsed < total) requestAnimationFrame(draw)
      else resolve()
    }
    draw()
  })

  await new Promise<void>((resolve) => {
    recorder.onstop = () => resolve()
    recorder.stop()
  })
  return new Blob(parts, { type: mime ?? 'video/webm' })
}
