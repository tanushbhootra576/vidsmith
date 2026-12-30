// Vidsmith voiceover — per-scene audio clips for the renderer/editor.
// Modes: "auto" (tries free edge-tts neural voices first, falls back to Windows SAPI),
//        "edge" (free Microsoft neural voices via edge-tts),
//        "sapi" (Windows built-in voices, offline),
//        "elevenlabs" (cloud voices, needs ELEVENLABS_API_KEY),
//        "off". Returns clips [{ offset, b64, mime, file }] or null.
import { execFile, spawn } from 'node:child_process'
import { mkdir, mkdtemp, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { estimateSeconds } from './brain.js'
import { getCachedVoice, hashSceneKey, saveCachedVoice } from './cache.js'
import { getAudioDuration, getFfmpegBin } from './edit.js'

const EDGE_VOICES = {
  aarav: { name: 'en-IN-PrabhatNeural', rate: '+0%', pitch: '-1Hz' },
  vikram: { name: 'en-IN-PrabhatNeural', rate: '+6%', pitch: '+0Hz' },
  priya: { name: 'en-IN-NeerjaExpressiveNeural', rate: '+0%', pitch: '+0Hz' },
  meera: { name: 'en-IN-NeerjaNeural', rate: '-3%', pitch: '+0Hz' },
  ryan: { name: 'en-US-AndrewMultilingualNeural', rate: '+0%', pitch: '+0Hz' },
  kabir: { name: 'en-US-BrianMultilingualNeural', rate: '+4%', pitch: '+0Hz' },
  zara: { name: 'en-US-AvaMultilingualNeural', rate: '+2%', pitch: '+0Hz' },
  emma: { name: 'en-US-EmmaMultilingualNeural', rate: '+0%', pitch: '+0Hz' },
  oliver: { name: 'en-GB-OliverNeural', rate: '+0%', pitch: '+0Hz' },
  hollie: { name: 'en-GB-HollieNeural', rate: '+0%', pitch: '+0Hz' },
}

const ELEVENLABS_VOICES = {
  aarav: 'ErXwobaYiN019PkySvjV', // Antoni — deep male
  kabir: 'pNInz6obpgDQGcFmaJgB', // Adam — energetic male
  ryan: 'ErXwobaYiN019PkySvjV',
  priya: 'EXAVITQu4vr4xnSDxMaL', // Sarah — warm female
  zara: 'EXAVITQu4vr4xnSDxMaL',
  meera: '21m00Tcm4TlvDq8ikWAM', // Rachel — soft female
}

function run(cmd, args, timeoutMs = 300000) {
  return new Promise((resolve, reject) => {
    execFile(cmd, args, { timeout: timeoutMs }, (err, stdout, stderr) => {
      if (err) {
        const msg = (stderr || stdout || err.message).toString().trim()
        reject(new Error(`${cmd} failed: ${msg.length > 500 ? msg.slice(-500) : msg}`))
      } else {
        resolve(stdout)
      }
    })
  })
}

const SAPI_VOICE_HINTS = {
  in: { Female: ['Heera', 'Neerja'], Male: ['Ravi', 'Prabhat'] },
  gb: { Female: ['Hazel', 'Sonia'], Male: ['George', 'Ryan'] },
  us: { Female: ['Zira', 'Aria', 'Jenny'], Male: ['David', 'Guy'] },
}

async function sapiClips(scenes, voice, offsets, dir, cacheDir = '') {
  if (process.platform !== 'win32') return null
  const sapiRate = Math.max(-10, Math.min(10, Math.round((voice.rate - 1) * 8)))
  const accent = (voice.accent || 'us').toLowerCase()
  const gender = voice.gender === 'Female' ? 'Female' : 'Male'
  const voiceName = SAPI_VOICE_HINTS[accent]?.[gender]?.[0] || (gender === 'Female' ? 'Zira' : 'David')
  const clips = new Array(scenes.length)
  const pending = []
  for (let i = 0; i < scenes.length; i++) {
    const file = `scene-${i + 1}.wav`
    const spoken = normalizeSpokenText(scenes[i].text)
    const cacheKey = cacheDir ? hashSceneKey({ engine: 'sapi', spoken, gender, accent, voiceName, sapiRate }) : ''
    const hit = cacheKey ? await getCachedVoice(cacheDir, cacheKey) : null
    if (hit) {
      await writeFile(join(dir, file), hit.buf)
      clips[i] = { offset: offsets[i], b64: hit.buf.toString('base64'), mime: hit.mime, file, cached: true }
    } else {
      pending.push({ i, file, text: spoken, cacheKey })
    }
  }
  if (pending.length) {
    const manifest = {
      gender,
      accent,
      voiceName,
      sapiRate,
      scenes: pending.map((p) => ({ file: p.file, text: p.text })),
    }
    const manifestPath = join(dir, 'manifest.json')
    await writeFile(manifestPath, JSON.stringify(manifest))
    const ps1 = fileURLToPath(new URL('./voice.ps1', import.meta.url))
    await run('powershell.exe', ['-ExecutionPolicy', 'Bypass', '-File', ps1, '-Manifest', manifestPath, '-OutDir', dir])
    for (const p of pending) {
      const buf = await readFile(join(dir, p.file))
      if (p.cacheKey) await saveCachedVoice(cacheDir, p.cacheKey, { buf, mime: 'audio/wav', ext: 'wav', cues: [] })
      clips[p.i] = { offset: offsets[p.i], b64: buf.toString('base64'), mime: 'audio/wav', file: p.file }
    }
  }
  return { clips, note: `Windows voice "${voiceName}" (${gender}, ${voice.label})`, log: '' }
}

async function elevenLabsClips(scenes, voice, offsets, dir, apiKey, cacheDir = '') {
  const key = apiKey || process.env.ELEVENLABS_API_KEY
  if (!key) throw new Error('ElevenLabs mode requested but no API key (set ELEVENLABS_API_KEY or spec.elevenLabsKey).')
  const voiceId = ELEVENLABS_VOICES[voice.id] || ELEVENLABS_VOICES[voice.gender === 'Female' ? 'priya' : 'aarav']
  const clips = []
  for (let i = 0; i < scenes.length; i++) {
    const spoken = normalizeSpokenText(scenes[i].text)
    const cacheKey = cacheDir ? hashSceneKey({ engine: 'elevenlabs', spoken, voiceId, model: 'eleven_multilingual_v2' }) : ''
    const file = `scene-${i + 1}.mp3`
    const hit = cacheKey ? await getCachedVoice(cacheDir, cacheKey) : null
    if (hit) {
      await writeFile(join(dir, file), hit.buf)
      clips.push({ offset: offsets[i], b64: hit.buf.toString('base64'), mime: hit.mime, file, cached: true })
      continue
    }
    const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voiceId}`, {
      method: 'POST',
      headers: { 'xi-api-key': key, 'Content-Type': 'application/json', Accept: 'audio/mpeg' },
      body: JSON.stringify({ text: spoken, model_id: 'eleven_multilingual_v2', voice_settings: { stability: 0.45, similarity_boost: 0.75 } }),
    })
    if (!res.ok) throw new Error(`ElevenLabs error ${res.status}: ${(await res.text()).slice(0, 200)}`)
    const buf = Buffer.from(await res.arrayBuffer())
    await writeFile(join(dir, file), buf)
    if (cacheKey) await saveCachedVoice(cacheDir, cacheKey, { buf, mime: 'audio/mpeg', ext: 'mp3', cues: [] })
    clips.push({ offset: offsets[i], b64: buf.toString('base64'), mime: 'audio/mpeg', file })
  }
  return { clips, note: `ElevenLabs voice for ${voice.name} (${voice.label})`, log: '' }
}

async function detectEdgeTts() {
  for (const [cmd, baseArgs] of [['edge-tts', []], ['python', ['-m', 'edge_tts']], ['python3', ['-m', 'edge_tts']]]) {
    try {
      await run(cmd, [...baseArgs, '--version'], 8000)
      return { cmd, baseArgs }
    } catch { /* try next */ }
  }
  return null
}

/**
 * Edge TTS emits subtitle cues for the normalized spoken text. Re-align those
 * timings onto the original scene copy so captions and SRT keep the author's
 * casing, acronyms, and punctuation.
 */
export function realignCueText(cues, originalText) {
  const list = Array.isArray(cues) ? cues : []
  const original = String(originalText || '').trim()
  if (!list.length || !original) return list
  const origWords = original.split(/\s+/).filter(Boolean)
  if (!origWords.length) return list
  if (list.length === 1) return [{ ...list[0], text: original }]
  const counts = list.map((c) => String(c.text || '').trim().split(/\s+/).filter(Boolean).length || 1)
  const total = counts.reduce((a, b) => a + b, 0)
  const out = []
  let idx = 0
  for (let i = 0; i < list.length; i++) {
    const remainingCues = list.length - i - 1
    const remainingWords = origWords.length - idx
    let take = i === list.length - 1
      ? remainingWords
      : Math.round((counts[i] / total) * origWords.length)
    if (i < list.length - 1) take = Math.max(1, Math.min(take, remainingWords - remainingCues))
    else take = Math.max(0, take)
    const text = origWords.slice(idx, idx + take).join(' ')
    idx += take
    if (text) out.push({ ...list[i], text })
  }
  return out
}

const DEFAULT_PRONUNCIATION = [
  [/\bhttps?:\/\/(www\.)?/gi, ''],
  [/\b([a-z0-9-]+)\.js\b/gi, '$1 dot J S'],
  [/\b([a-z0-9-]+)\.ts\b/gi, '$1 dot T S'],
  [/\b([a-z0-9-]+)\.json\b/gi, '$1 dot jay-son'],
  [/\b1080p\b/gi, '1080 p'],
  [/\b720p\b/gi, '720 p'],
  [/\b48kHz\b/gi, '48 kilohertz'],
  [/\b9:16\b/g, '9 by 16'],
  [/\b16:9\b/g, '16 by 9'],
  [/\b1:1\b/g, '1 by 1'],
  [/\bLUFS\b/gi, 'luffs'],
  [/\bJSON\b/g, 'jay-son'],
  [/\bCLI\b/g, 'C L I'],
  [/\bAPI\b/g, 'A P I'],
  [/\bTTS\b/g, 'T T S'],
  [/\bUI\b/g, 'U I'],
  [/\bURL\b/g, 'U R L'],
  [/\bMP4\b/gi, 'M P 4'],
  [/\bnpm\b/g, 'N P M'],
  [/\bnpx\b/g, 'N P X'],
  [/\bpnpm\b/g, 'P N P M'],
]

export function normalizeSpokenText(text, dictionary = null) {
  let out = String(text || '')
    .replace(/\s*[—–]{1,2}\s*/g, ', ')
  if (dictionary && typeof dictionary === 'object') {
    for (const [k, v] of Object.entries(dictionary)) {
      if (!k) continue
      const esc = k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      out = out.replace(new RegExp(`\\b${esc}\\b`, 'gi'), String(v))
    }
  }
  for (const [re, rep] of DEFAULT_PRONUNCIATION) {
    out = out.replace(re, rep)
  }
  return out
    // Split glued CamelCase / PascalCase names so TTS reads each word.
    .replace(/\bThe([A-Z][a-z])/g, 'The $1')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    // Title-case all-caps acronyms so "RAG" reads as a word, not letters.
    .replace(/\b([A-Z]{2,})\b/g, (m) => m[0] + m.slice(1).toLowerCase())
    .replace(/\s{2,}/g, ' ')
    .trim()
}

export function parseVttCues(vttText) {
  const lines = String(vttText || '').replace(/\r/g, '').split('\n')
  const cues = []
  const toSec = (ts) => {
    const parts = ts.trim().replace(',', '.').split(':').map(Number)
    if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2]
    if (parts.length === 2) return parts[0] * 60 + parts[1]
    return 0
  }
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(/^(\d{1,2}:?\d{2}:\d{2}[.,]\d{3})\s+-->\s+(\d{1,2}:?\d{2}:\d{2}[.,]\d{3})/)
    if (!m) continue
    const start = toSec(m[1])
    const end = toSec(m[2])
    const textLines = []
    let j = i + 1
    while (j < lines.length && lines[j].trim() !== '') {
      textLines.push(lines[j].trim())
      j++
    }
    const text = textLines.join(' ').replace(/<[^>]+>/g, '').trim()
    if (text && end > start) cues.push({ start, end, text })
    i = j
  }
  return cues
}

function edgeFallbackVoices(primaryName, gender) {
  const accent = (primaryName.match(/^en-(IN|US|GB)-/) || [null, 'US'])[1]
  const male = gender === 'Male'
  const table = {
    IN: male ? ['en-IN-PrabhatNeural', 'en-US-AndrewMultilingualNeural'] : ['en-IN-NeerjaExpressiveNeural', 'en-IN-NeerjaNeural', 'en-US-AvaMultilingualNeural'],
    US: male ? ['en-US-AndrewMultilingualNeural', 'en-US-BrianMultilingualNeural'] : ['en-US-AvaMultilingualNeural', 'en-US-EmmaMultilingualNeural'],
    GB: male ? ['en-GB-OliverNeural', 'en-US-AndrewMultilingualNeural'] : ['en-GB-HollieNeural', 'en-GB-SoniaNeural', 'en-US-AvaMultilingualNeural'],
  }
  return [...new Set([primaryName, ...(table[accent] || table.US)])]
}

async function edgeTtsClips(scenes, voice, offsets, dir, runner, cacheDir = '') {
  const cfg = voice.edgeVoice
    ? { name: voice.edgeVoice, rate: voice.edgeRate || '+0%', pitch: voice.edgePitch || '+0Hz' }
    : (EDGE_VOICES[voice.id] || (voice.gender === 'Female' ? EDGE_VOICES.priya : EDGE_VOICES.aarav))
  const clips = []
  let lockedVoice = null
  for (let i = 0; i < scenes.length; i++) {
    const file = `scene-${i + 1}.mp3`
    const vttFile = `scene-${i + 1}.vtt`
    const outPath = join(dir, file)
    const vttPath = join(dir, vttFile)
    const spoken = normalizeSpokenText(scenes[i].text)
    const voiceCandidates = lockedVoice ? [lockedVoice] : edgeFallbackVoices(cfg.name, voice.gender)

    let hit = null
    let hitVoice = ''
    for (const vName of voiceCandidates) {
      const key = cacheDir ? hashSceneKey({ engine: 'edge', v: 2, spoken, voice: vName, rate: cfg.rate, pitch: cfg.pitch }) : ''
      const cached = key ? await getCachedVoice(cacheDir, key) : null
      if (cached) { hit = cached; hitVoice = vName; break }
    }
    if (hit) {
      await writeFile(outPath, hit.buf)
      await rm(vttPath, { force: true }).catch(() => {})
      if (!lockedVoice) lockedVoice = hitVoice
      clips.push({ offset: offsets[i], b64: hit.buf.toString('base64'), mime: hit.mime, file, cues: hit.cues, cached: true })
      continue
    }

    let lastErr
    let chosenVoice = ''
    for (const vName of voiceCandidates) {
      const vArgs = [...runner.baseArgs, '--voice', vName]
      if (cfg.rate && cfg.rate !== '+0%') vArgs.push(`--rate=${cfg.rate}`)
      if (cfg.pitch && cfg.pitch !== '+0Hz') vArgs.push(`--pitch=${cfg.pitch}`)
      vArgs.push('--text', spoken, '--write-media', outPath, '--write-subtitles', vttPath)
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          await run(runner.cmd, vArgs, 20000)
          lastErr = null
          chosenVoice = vName
          break
        } catch (e) {
          lastErr = e
          if (attempt < 2) await new Promise((r) => setTimeout(r, 1800 * (attempt + 1)))
        }
      }
      if (!lastErr) break
    }
    if (lastErr) throw lastErr
    if (!lockedVoice) lockedVoice = chosenVoice
    await new Promise((r) => setTimeout(r, 900))

    const buf = await readFile(outPath)
    const vttRaw = await readFile(vttPath, 'utf8').catch(() => '')
    const cues = realignCueText(parseVttCues(vttRaw), scenes[i].text)
    const usedKey = cacheDir ? hashSceneKey({ engine: 'edge', v: 2, spoken, voice: chosenVoice, rate: cfg.rate, pitch: cfg.pitch }) : ''
    if (usedKey) await saveCachedVoice(cacheDir, usedKey, { buf, mime: 'audio/mpeg', ext: 'mp3', cues })
    clips.push({ offset: offsets[i], b64: buf.toString('base64'), mime: 'audio/mpeg', file, cues })
  }
  return { clips, note: `edge-tts neural voice "${lockedVoice || cfg.name}" (${voice.gender}, ${voice.accentLabel || voice.label})`, log: '' }
}

/**
 * Analyze decoded 16-bit mono PCM at 10ms resolution. Returns active-window
 * bounds plus internal silence gaps longer than `minPauseSec` (word gaps are
 * left alone). Doing this ourselves avoids ffmpeg silenceremove's quirky
 * negative stop_periods behavior, which can drop speech after the second pause.
 */
export function analyzeClipPcm(buf, sampleRate = 24000, { thresholdDb = -45, minPauseSec = 0.5 } = {}) {
  const win = Math.max(1, Math.round(sampleRate * 0.01))
  const nWin = Math.floor((buf.length / 2) / win)
  if (!nWin) return null
  const thr = Math.pow(10, thresholdDb / 20)
  const active = new Array(nWin)
  let first = -1
  let last = -1
  for (let w = 0; w < nWin; w++) {
    let sum = 0
    const base = w * win * 2
    for (let i = 0; i < win; i++) {
      const v = buf.readInt16LE(base + i * 2) / 32768
      sum += v * v
    }
    const on = Math.sqrt(sum / win) >= thr
    active[w] = on
    if (on) {
      if (first < 0) first = w
      last = w
    }
  }
  if (first < 0) return null
  const winSec = win / sampleRate
  const total = (buf.length / 2) / sampleRate
  const gaps = []
  let runStart = -1
  for (let w = first + 1; w <= last + 1; w++) {
    const silent = w <= last && !active[w]
    if (silent && runStart < 0) runStart = w
    if (!silent && runStart >= 0) {
      const length = (w - runStart) * winSec
      if (length > minPauseSec) gaps.push({ start: runStart * winSec, end: w * winSec })
      runStart = -1
    }
  }
  return {
    total,
    start: Math.max(0, first * winSec - 0.05),
    end: Math.min(total, (last + 1) * winSec + 0.10),
    gaps,
  }
}

/**
 * Trim lead/tail silence and squeeze long TTS sentence pauses down to a natural
 * beat, re-encoding the clip in place. Returns a time mapper for VTT cues.
 */
export async function processClipPauses(filePath, mime, { targetPauseSec = 0.26 } = {}) {
  if (!filePath || !existsSync(filePath)) return null
  const bin = await getFfmpegBin().catch(() => null)
  if (!bin) return null
  const decoded = await new Promise((resolve) => {
    execFile(bin, ['-v', 'error', '-i', filePath, '-f', 's16le', '-ac', '1', '-ar', '24000', '-'], { encoding: 'buffer', maxBuffer: 64 * 1024 * 1024, timeout: 30000 }, (err, stdout) => resolve(err ? null : stdout))
  })
  if (!decoded || !decoded.length) return null
  const info = analyzeClipPcm(decoded, 24000)
  if (!info) return null
  const { start, end } = info
  const gaps = info.gaps.map((g) => ({
    start: Math.max(start, Math.min(end, g.start)),
    end: Math.max(start, Math.min(end, g.end)),
  })).filter((g) => g.end - g.start > targetPauseSec + 0.15)
  const trimmed = start > 0.06 || end < info.total - 0.06
  if (!trimmed && gaps.length === 0) return null

  const P = targetPauseSec
  const segments = []
  let cursor = start
  for (const g of gaps) {
    if (g.start > cursor + 0.15) segments.push([cursor, g.start + P])
    cursor = g.end
  }
  if (end > cursor + 0.15) segments.push([cursor, end])
  if (!segments.length) return null

  const isWav = /wav/.test(String(mime || '')) || /\.wav$/i.test(filePath)
  const tmp = filePath.replace(/(\.[a-z0-9]+)$/i, `.trim$1`)
  if (tmp === filePath) return null
  const codec = isWav ? ['-c:a', 'pcm_s16le'] : ['-c:a', 'libmp3lame', '-b:a', '128k']
  try {
    let filter
    if (segments.length === 1) {
      const [a, b] = segments[0]
      filter = `[0:a]atrim=start=${a.toFixed(3)}:end=${b.toFixed(3)},asetpts=PTS-STARTPTS[out]`
    } else {
      const parts = segments.map(([a, b], i) => `[0:a]atrim=start=${a.toFixed(3)}:end=${b.toFixed(3)},asetpts=PTS-STARTPTS[s${i}]`)
      const labels = segments.map((_, i) => `[s${i}]`).join('')
      filter = `${parts.join(';')};${labels}concat=n=${segments.length}:v=0:a=1[out]`
    }
    await run(bin, ['-y', '-hide_banner', '-loglevel', 'error', '-i', filePath, '-filter_complex', filter, '-map', '[out]', ...codec, tmp], 30000)
    if (!existsSync(tmp)) return null
    await rename(tmp, filePath)
  } catch {
    await rm(tmp, { force: true }).catch(() => {})
    return null
  }

  const newDuration = end - start - gaps.reduce((n, g) => n + (g.end - g.start) - P, 0)
  const mapTime = (t) => {
    const x = Number(t) || 0
    if (x <= start) return 0
    if (x >= end) return Math.max(0, newDuration)
    let out = 0
    let cur = start
    for (const g of gaps) {
      if (x <= g.start) break
      out += Math.min(x, g.start) - cur
      if (x <= g.end) return Math.max(0, Math.min(newDuration, out + Math.min(P, x - g.start)))
      out += P
      cur = g.end
    }
    out += x - cur
    return Math.max(0, Math.min(newDuration, out))
  }
  return { start, end, newDuration, mapped: trimmed || gaps.length > 0, mapTime }
}

export function wavDuration(buf) {
  if (buf.length < 44 || buf.toString('ascii', 0, 4) !== 'RIFF') return 0
  const byteRate = buf.readUInt32LE(28)
  if (!byteRate) return 0
  return (buf.length - 44) / byteRate
}

export function mp3Duration(buf) {
  const bitratesV1L3 = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 0]
  const bitratesV2L3 = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160, 0]
  const ratesV1 = [44100, 48000, 32000, 0]
  const ratesV2 = [22050, 24000, 16000, 0]
  const ratesV25 = [11025, 12000, 8000, 0]
  let i = 0
  if (buf.length >= 10 && buf.toString('ascii', 0, 3) === 'ID3') {
    i = 10 + ((buf[6] & 0x7f) << 21 | (buf[7] & 0x7f) << 14 | (buf[8] & 0x7f) << 7 | (buf[9] & 0x7f))
  }
  let total = 0
  while (i + 4 <= buf.length) {
    if (buf[i] !== 0xff || (buf[i + 1] & 0xe0) !== 0xe0) { i++; continue }
    const ver = (buf[i + 1] >> 3) & 0x03
    const layer = (buf[i + 1] >> 1) & 0x03
    const brIdx = (buf[i + 2] >> 4) & 0x0f
    const srIdx = (buf[i + 2] >> 2) & 0x03
    const pad = (buf[i + 2] >> 1) & 0x01
    if (ver === 1 || layer !== 1 || brIdx === 0 || brIdx === 15 || srIdx === 3) { i++; continue }
    const isV1 = ver === 3
    const br = (isV1 ? bitratesV1L3[brIdx] : bitratesV2L3[brIdx]) * 1000
    const sr = isV1 ? ratesV1[srIdx] : (ver === 2 ? ratesV2[srIdx] : ratesV25[srIdx])
    const samples = isV1 ? 1152 : 576
    const frameLen = Math.floor((samples / 8 * br) / sr) + pad
    if (frameLen <= 0) break
    total += samples / sr
    i += frameLen
  }
  return total
}

export async function detectOfflineNeural() {
  for (const [cmd, baseArgs] of [['kokoro-tts', []], ['python', ['-m', 'kokoro_onnx']], ['python', ['-c', 'import kokoro']]]) {
    try {
      await run(cmd, [...baseArgs, ...(cmd === 'python' && baseArgs[0] === '-c' ? [] : ['--help'])], 5000)
      return { kind: 'kokoro', cmd, baseArgs, modelPath: '' }
    } catch { /* try next */ }
  }
  const modelEnv = process.env.VIDSMITH_PIPER_MODEL || ''
  let modelPath = modelEnv && existsSync(modelEnv) ? modelEnv : ''
  if (!modelPath) {
    const modelsDir = join(homedir(), '.vidsmith', 'models')
    const files = await readdir(modelsDir).catch(() => [])
    const onnx = files.find((f) => f.endsWith('.onnx'))
    if (onnx) modelPath = join(modelsDir, onnx)
  }
  if (modelPath) {
    for (const [cmd, baseArgs] of [['piper', []], ['python', ['-m', 'piper']]]) {
      try {
        await run(cmd, [...baseArgs, '--help'], 5000)
        return { kind: 'piper', cmd, baseArgs, modelPath }
      } catch { /* try next */ }
    }
  }
  return null
}

function runWithStdin(cmd, args, text, timeoutMs = 60000) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { stdio: ['pipe', 'pipe', 'pipe'], timeout: timeoutMs })
    let stderr = ''
    child.stderr.on('data', (d) => { stderr += d.toString() })
    child.on('error', reject)
    child.on('close', (code) => {
      if (code === 0) resolve()
      else reject(new Error(`${cmd} failed (${code}): ${stderr.slice(-400)}`))
    })
    child.stdin.write(text)
    child.stdin.end()
  })
}

async function offlineNeuralClips(scenes, voice, offsets, dir, runner, cacheDir = '') {
  const clips = []
  for (let i = 0; i < scenes.length; i++) {
    const file = `scene-${i + 1}.wav`
    const outPath = join(dir, file)
    const spoken = normalizeSpokenText(scenes[i].text)
    const cacheKey = cacheDir
      ? hashSceneKey({ engine: runner.kind, spoken, voice: voice.id, gender: voice.gender, model: runner.modelPath || '' })
      : ''
    const hit = cacheKey ? await getCachedVoice(cacheDir, cacheKey) : null
    if (hit) {
      await writeFile(outPath, hit.buf)
      clips.push({ offset: offsets[i], b64: hit.buf.toString('base64'), mime: hit.mime, file, cached: true })
      continue
    }
    if (runner.kind === 'piper') {
      await runWithStdin(runner.cmd, [...runner.baseArgs, '--model', runner.modelPath, '--output_file', outPath], spoken)
    } else {
      await runWithStdin(runner.cmd, [...runner.baseArgs, '--output', outPath], spoken)
    }
    const buf = await readFile(outPath)
    if (cacheKey) await saveCachedVoice(cacheDir, cacheKey, { buf, mime: 'audio/wav', ext: 'wav', cues: [] })
    clips.push({ offset: offsets[i], b64: buf.toString('base64'), mime: 'audio/wav', file })
  }
  return { clips, note: `Offline neural ${runner.kind} (${voice.name})`, log: '' }
}

/**
 * @param mode "auto" | "kokoro" | "edge" | "piper" | "sapi" | "elevenlabs" | "off"
 */
export async function generateClips(scenes, voice, { mode = 'auto', outDir, apiKey, cache = true, cacheDir, gapSec = 0.25 } = {}) {
  if (mode === 'off') return null
  const clampedGap = Math.max(0.2, Math.min(0.4, Number(gapSec) || 0.25))
  const offsets = []
  let acc = 0
  for (const s of scenes) { offsets.push(acc); acc += estimateSeconds(s.text, voice.rate) }

  const dir = outDir || await mkdtemp(join(tmpdir(), 'vidsmith-voice-'))
  const resolvedCache = cache === false ? '' : (cacheDir || join(homedir(), '.vidsmith', 'cache', 'voice'))
  await mkdir(dir, { recursive: true })
  // Remove stale audio/caption files from any prior run in the same folder
  for (const f of await readdir(dir).catch(() => [])) {
    if (/^scene-\d+\.(wav|mp3|vtt)$/i.test(f)) await rm(join(dir, f), { force: true }).catch(() => {})
  }

  let res = null
  if (mode === 'elevenlabs') {
    res = await elevenLabsClips(scenes, voice, offsets, dir, apiKey, resolvedCache)
  } else if (mode === 'kokoro' || mode === 'piper' || mode === 'auto') {
    const offlineNeural = await detectOfflineNeural()
    if (offlineNeural && (mode === 'auto' || offlineNeural.kind === mode)) {
      res = await offlineNeuralClips(scenes, voice, offsets, dir, offlineNeural, resolvedCache).catch(() => null)
    } else if (mode === 'piper' || mode === 'kokoro') {
      throw new Error(`${mode} requested but no local neural TTS binary/model found.`)
    }
  }
  if (!res && (mode === 'edge' || mode === 'auto')) {
    const runner = await detectEdgeTts()
    if (runner) {
      try {
        res = await edgeTtsClips(scenes, voice, offsets, dir, runner, resolvedCache)
      } catch (e) {
        if (mode === 'edge') throw e
        console.log(`   ⚠️ edge-tts failed (${e.message.slice(0, 140)}) — trying fallback voice…`)
      }
    } else if (mode === 'edge') {
      throw new Error('edge-tts not found. Install with: pip install edge-tts')
    }
  }
  if (!res && mode !== 'elevenlabs') res = await sapiClips(scenes, voice, offsets, dir, resolvedCache)
  if (!res) return null

  // Trim lead/tail silence and tighten long TTS sentence pauses so narration
  // stays musical and captions/cuts stay 1:1 synced with the cleaned audio.
  let accReal = 0
  const durations = []
  for (let i = 0; i < res.clips.length; i++) {
    const clipPath = join(dir, res.clips[i].file)
    const proc = await processClipPauses(clipPath, res.clips[i].mime)
    if (proc) {
      const cleanedBuf = await readFile(clipPath).catch(() => null)
      if (cleanedBuf) res.clips[i].b64 = cleanedBuf.toString('base64')
    }
    const fileBuf = await readFile(clipPath).catch(() => null)
    let measured = fileBuf ? (res.clips[i].mime === 'audio/wav' ? wavDuration(fileBuf) : mp3Duration(fileBuf)) : 0
    if (!measured) measured = await getAudioDuration(clipPath).catch(() => 0)
    if (Array.isArray(res.clips[i].cues) && res.clips[i].cues.length) {
      res.clips[i].cues = res.clips[i].cues.map((c) => {
        const mappedStart = proc ? proc.mapTime(c.start) : Number(c.start || 0)
        const mappedEnd = proc ? proc.mapTime(c.end) : Number(c.end || 0)
        const start = Math.max(0, mappedStart)
        const end = measured > 0
          ? Math.min(measured, Math.max(start + 0.2, mappedEnd))
          : Math.max(start + 0.2, mappedEnd)
        return { ...c, start, end }
      })
    }
    const dur = Math.max(1.5, measured > 0 ? measured + clampedGap : estimateSeconds(scenes[i].text, voice.rate))
    res.clips[i].offset = accReal
    res.clips[i].duration = dur
    durations.push(dur)
    accReal += dur
  }
  return { ...res, durations, dir }
}
