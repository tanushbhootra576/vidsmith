// Vidsmith segment cache — content-addressed caching for TTS clips & cues.
import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

export function hashSceneKey(payload) {
  return createHash('sha256').update(JSON.stringify(payload)).digest('hex').slice(0, 24)
}

export async function getCachedVoice(cacheDir, key) {
  if (!cacheDir || !key) return null
  try {
    const meta = JSON.parse(await readFile(join(cacheDir, `${key}.json`), 'utf8'))
    const buf = await readFile(join(cacheDir, `${key}.${meta.ext || 'mp3'}`))
    return { buf, mime: meta.mime || 'audio/mpeg', ext: meta.ext || 'mp3', cues: meta.cues || [] }
  } catch {
    return null
  }
}

export async function saveCachedVoice(cacheDir, key, { buf, mime = 'audio/mpeg', ext = 'mp3', cues = [] }) {
  if (!cacheDir || !key || !buf) return
  await mkdir(cacheDir, { recursive: true })
  await writeFile(join(cacheDir, `${key}.${ext}`), buf)
  await writeFile(join(cacheDir, `${key}.json`), JSON.stringify({ mime, ext, cues }))
}
