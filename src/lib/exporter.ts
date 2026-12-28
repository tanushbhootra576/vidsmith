import { chunkText } from './captions'
import { emojiFor, themeById } from './themes'
import { estimateSeconds } from './viral'
import type { Scene, VideoFormat } from './types'

export interface ExportParams {
  scenes: Scene[]
  format: VideoFormat
  rate: number
  onProgress?: (pct: number) => void
}

function canvasSize(format: VideoFormat): [number, number] {
  if (format === '16:9') return [1920, 1080]
  if (format === '1:1') return [1080, 1080]
  return [1080, 1920]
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

function loadImage(url: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => resolve(img)
    img.onerror = () => resolve(null)
    img.src = url
  })
}

/**
 * Renders the video on canvas frame-by-frame and records it with MediaRecorder.
 * Visual track + burned-in captions. Voice plays in Preview (browser TTS audio
 * cannot be muxed into a canvas recording) — export the SRT + script alongside.
 */
export async function exportVideo({ scenes, format, rate, onProgress }: ExportParams): Promise<Blob> {
  const [W, H] = canvasSize(format)
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas not available')

  // preload scene images (graceful fallback to themed backgrounds)
  const images = new Map<string, HTMLImageElement>()
  await Promise.all(
    scenes.map(async (s) => {
      if (s.imageSeed) {
        const img = await loadImage(`https://picsum.photos/seed/${encodeURIComponent(s.imageSeed)}/${W}/${H}`)
        if (img) images.set(s.id, img)
      }
    }),
  )

  const stream = canvas.captureStream(30)
  const mime = ['video/webm;codecs=vp9', 'video/webm', 'video/mp4'].find((m) => {
    try { return MediaRecorder.isTypeSupported(m) } catch { return false }
  })
  const recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 8_000_000 })
  const parts: BlobPart[] = []
  recorder.ondataavailable = (e) => { if (e.data.size) parts.push(e.data) }

  const total = scenes.reduce((n, s) => n + estimateSeconds(s.text, rate), 0)
  const startedAt = performance.now()

  await new Promise<void>((resolve) => {
    recorder.start(200)
    const draw = () => {
      const elapsed = (performance.now() - startedAt) / 1000
      let offset = 0
      let active = scenes[scenes.length - 1]
      let sceneStart = 0
      for (const s of scenes) {
        const d = estimateSeconds(s.text, rate)
        if (elapsed < offset + d || s === scenes[scenes.length - 1]) {
          active = s
          sceneStart = offset
          break
        }
        offset += d
      }
      const theme = themeById(active.themeId)
      const img = images.get(active.id)
      ctx.fillStyle = theme.bg
      ctx.fillRect(0, 0, W, H)
      if (img) {
        ctx.globalAlpha = 0.55
        constscaleDraw(ctx, img, W, H)
        ctx.globalAlpha = 1
        ctx.fillStyle = 'rgba(0,0,0,0.35)'
        ctx.fillRect(0, 0, W, H)
      }

      const local = Math.max(0, elapsed - sceneStart)
      const accent = img ? '#ff4d24' : theme.accent
      const fg = img ? '#ffffff' : theme.fg
      const muted = img ? '#d7d7de' : theme.muted

      // top meta row
      ctx.fillStyle = muted
      ctx.font = `700 ${Math.round(W * 0.026)}px Archivo, sans-serif`
      ctx.textAlign = 'left'
      ctx.fillText(`SASTRA STUDIO`, W * 0.07, H * 0.07)
      ctx.textAlign = 'right'
      ctx.fillText(active.role.toUpperCase(), W * 0.93, H * 0.07)

      // big emoji
      ctx.textAlign = 'center'
      ctx.font = `${Math.round(W * 0.17)}px serif`
      ctx.fillText(emojiFor(active.visual), W / 2, H * 0.34)

      // headline text (wrapped, upper area)
      ctx.fillStyle = fg
      ctx.font = `800 ${Math.round(W * 0.052)}px Archivo, sans-serif`
      const lines = wrapLines(ctx, active.text, W * 0.82).slice(0, 5)
      const lineH = W * 0.068
      let y = H * 0.44
      for (const ln of lines) {
        ctx.fillText(ln, W / 2, y)
        y += lineH
      }

      // karaoke caption chunk
      const chunks = chunkText(active.text, 3)
      const per = estimateSeconds(active.text, rate) / Math.max(1, chunks.length)
      const idx = Math.min(chunks.length - 1, Math.floor(local / per))
      const caption = (chunks[idx] ?? '').toUpperCase()
      ctx.font = `900 ${Math.round(W * 0.045)}px Archivo, sans-serif`
      const tw = ctx.measureText(caption).width
      const padX = W * 0.035
      const boxH = W * 0.085
      const boxY = H * 0.82
      ctx.fillStyle = accent
      roundRect(ctx, W / 2 - tw / 2 - padX, boxY - boxH + W * 0.02, tw + padX * 2, boxH, W * 0.018)
      ctx.fill()
      ctx.fillStyle = img ? '#fff' : theme.bg === '#ff4d24' ? '#fff' : '#111116'
      ctx.fillText(caption, W / 2, boxY)

      // progress bar
      ctx.fillStyle = 'rgba(127,127,140,0.4)'
      ctx.fillRect(0, H - H * 0.012, W, H * 0.012)
      ctx.fillStyle = accent
      ctx.fillRect(0, H - H * 0.012, W * Math.min(1, elapsed / Math.max(0.1, total)), H * 0.012)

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

function constscaleDraw(ctx: CanvasRenderingContext2D, img: HTMLImageElement, W: number, H: number) {
  // cover-fit draw
  const scale = Math.max(W / img.width, H / img.height)
  const w = img.width * scale
  const h = img.height * scale
  ctx.drawImage(img, (W - w) / 2, (H - h) / 2, w, h)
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
