import { estimateSeconds } from './viral'
import type { Scene } from './types'

export interface CaptionChunk {
  text: string
  start: number
  end: number
}

export function chunkText(text: string, size = 3): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean)
  const out: string[] = []
  for (let i = 0; i < words.length; i += size) out.push(words.slice(i, i + size).join(' '))
  return out.length ? out : [text]
}

export function sceneCaptions(scene: Scene, offset: number, rate = 1): CaptionChunk[] {
  const dur = estimateSeconds(scene.text, rate)
  const chunks = chunkText(scene.text, 3)
  const per = dur / Math.max(1, chunks.length)
  return chunks.map((text, i) => ({ text, start: offset + i * per, end: offset + (i + 1) * per }))
}

export function allCaptions(scenes: Scene[], rate = 1): CaptionChunk[] {
  let offset = 0
  const out: CaptionChunk[] = []
  for (const s of scenes) {
    out.push(...sceneCaptions(s, offset, rate))
    offset += estimateSeconds(s.text, rate)
  }
  return out
}

function srtTime(sec: number): string {
  const totalMs = Math.max(0, Math.round(sec * 1000))
  const ms = totalMs % 1000
  const totalSec = Math.floor(totalMs / 1000)
  const s = totalSec % 60
  const m = Math.floor(totalSec / 60) % 60
  const h = Math.floor(totalSec / 3600)
  const p = (n: number, l = 2) => String(n).padStart(l, '0')
  return `${p(h)}:${p(m)}:${p(s)},${p(ms, 3)}`
}

export function buildSrt(scenes: Scene[], rate = 1): string {
  return allCaptions(scenes, rate)
    .map((c, i) => `${i + 1}\n${srtTime(c.start)} --> ${srtTime(c.end)}\n${c.text.toUpperCase()}\n`)
    .join('\n')
}

export function downloadText(filename: string, text: string, type = 'text/plain'): void {
  const blob = new Blob([text], { type })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 800)
}

export function formatClock(sec: number): string {
  const m = Math.floor(sec / 60)
  const s = Math.floor(sec % 60)
  return `${m}:${String(s).padStart(2, '0')}`
}
