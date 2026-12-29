// Vidsmith voiceover — per-scene audio clips for the renderer/editor.
// Modes: "auto" (tries free edge-tts neural voices first, falls back to Windows SAPI),
//        "edge" (free Microsoft neural voices via edge-tts),
//        "sapi" (Windows built-in voices, offline),
//        "elevenlabs" (cloud voices, needs ELEVENLABS_API_KEY),
//        "off". Returns clips [{ offset, b64, mime, file }] or null.
import { execFile, spawn } from 'node:child_process'
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { estimateSeconds } from './brain.js'
import { getCachedVoice, hashSceneKey, saveCachedVoice } from './cache.js'
import { getAudioDuration } from './edit.js'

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

async function sapiClips(scenes, voice, offsets, dir) {
  if (process.platform !== 'win32') return null
  const sapiRate = Math.max(-10, Math.min(10, Math.round((voice.rate - 1) * 8)))
  const voiceName = voice.gender === 'Female' ? 'Zira' : 'David'
  const manifest = {
    gender: voice.gender,
    voiceName,
    sapiRate,
    scenes: scenes.map((s, i) => ({ file: `scene-${i + 1}.wav`, text: s.text })),
  }
  const manifestPath = join(dir, 'manifest.json')
  await writeFile(manifestPath, JSON.stringify(manifest))
  const ps1 = fileURLToPath(new URL('./voice.ps1', import.meta.url))
  const out = await run('powershell.exe', ['-ExecutionPolicy', 'Bypass', '-File', ps1, '-Manifest', manifestPath, '-OutDir', dir])
  const clips = []
  for (let i = 0; i < scenes.length; i++) {
    const file = `scene-${i + 1}.wav`
    const buf = await readFile(join(dir, file))
    clips.push({ offset: offsets[i], b64: buf.toString('base64'), mime: 'audio/wav', file })
  }
  return { clips, note: `Windows voice "${voiceName}" (${voice.gender}, ${voice.label})` , log: String(out).trim() }
}

async function elevenLabsClips(scenes, voice, offsets, dir, apiKey) {
  const key = apiKey || process.env.ELEVENLABS_API_KEY
  if (!key) throw new Error('ElevenLabs mode requested but no API key (set ELEVENLABS_API_KEY or spec.elevenLabsKey).')
  const voiceId = ELEVENLABS_VOICES[voice.id] || ELEVENLABS_VOICES[voice.gender === 'Female' ? 'priya' : 'aarav']
  const clips = []
  for (let i = 0; i < scenes.length; i++) {
    const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voiceId}`, {
      method: 'POST',
      headers: { 'xi-api-key': key, 'Content-Type': 'application/json', Accept: 'audio/mpeg' },
      body: JSON.stringify({ text: scenes[i].text, model_id: 'eleven_multilingual_v2', voice_settings: { stability: 0.45, similarity_boost: 0.75 } }),
    })
    if (!res.ok) throw new Error(`ElevenLabs error ${res.status}: ${(await res.text()).slice(0, 200)}`)
    const buf = Buffer.from(await res.arrayBuffer())
    const file = `scene-${i + 1}.mp3`
    await writeFile(join(dir, file), buf)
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

export function normalizeSpokenText(text) {
  return String(text || '')
    .replace(/\s*[—–]{1,2}\s*/g, ', ')
    .replace(/\bTheSuperRAG\b/gi, 'The Super Rag')
    .replace(/\bSuperRAG\b/gi, 'Super Rag')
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

async function edgeTtsClips(scenes, voice, offsets, dir, runner, cacheDir = '') {
  const cfg = voice.edgeVoice
    ? { name: voice.edgeVoice, rate: voice.edgeRate || '+0%', pitch: voice.edgePitch || '+0Hz' }
    : (EDGE_VOICES[voice.id] || (voice.gender === 'Female' ? EDGE_VOICES.priya : EDGE_VOICES.aarav))
  const clips = []
  for (let i = 0; i < scenes.length; i++) {
    const file = `scene-${i + 1}.mp3`
    const vttFile = `scene-${i + 1}.vtt`
    const outPath = join(dir, file)
    const vttPath = join(dir, vttFile)
    const spoken = normalizeSpokenText(scenes[i].text)
    const cacheKey = cacheDir ? hashSceneKey({ spoken, voice: cfg.name, rate: cfg.rate, pitch: cfg.pitch }) : ''
    const hit = cacheKey ? await getCachedVoice(cacheDir, cacheKey) : null
    if (hit) {
      await writeFile(outPath, hit.buf)
      clips.push({ offset: offsets[i], b64: hit.buf.toString('base64'), mime: hit.mime, file, cues: hit.cues, cached: true })
      continue
    }

    let lastErr
    const voiceCandidates = [cfg.name, ...(voice.gender === 'Male' ? ['en-US-AndrewMultilingualNeural'] : ['en-IN-NeerjaExpressiveNeural', 'en-US-AvaMultilingualNeural'])]
    for (const vName of voiceCandidates) {
      const vArgs = [...runner.baseArgs, '--voice', vName]
      if (cfg.rate && cfg.rate !== '+0%') vArgs.push(`--rate=${cfg.rate}`)
      if (cfg.pitch && cfg.pitch !== '+0Hz') vArgs.push(`--pitch=${cfg.pitch}`)
      vArgs.push('--text', spoken, '--write-media', outPath, '--write-subtitles', vttPath)
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          await run(runner.cmd, vArgs, 20000)
          lastErr = null
          break
        } catch (e) {
          lastErr = e
          if (attempt < 2) await new Promise((r) => setTimeout(r, 1800 * (attempt + 1)))
        }
      }
      if (!lastErr) break
    }
    if (lastErr) throw lastErr
    await new Promise((r) => setTimeout(r, 900))

    const buf = await readFile(outPath)
    const vttRaw = await readFile(vttPath, 'utf8').catch(() => '')
    const cues = parseVttCues(vttRaw)
    if (cacheKey) await saveCachedVoice(cacheDir, cacheKey, { buf, mime: 'audio/mpeg', ext: 'mp3', cues })
    clips.push({ offset: offsets[i], b64: buf.toString('base64'), mime: 'audio/mpeg', file, cues })
  }
  return { clips, note: `edge-tts neural voice "${cfg.name}" (${voice.gender}, ${voice.accentLabel || voice.label})`, log: '' }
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
  for (const [cmd, baseArgs] of [['kokoro-tts', []], ['python', ['-m', 'kokoro_onnx']]]) {
    try {
      await run(cmd, [...baseArgs, '--help'], 5000)
      return { kind: 'kokoro', cmd, baseArgs, modelPath: '' }
    } catch { /* try next */ }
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

async function offlineNeuralClips(scenes, voice, offsets, dir, runner) {
  const clips = []
  for (let i = 0; i < scenes.length; i++) {
    const file = `scene-${i + 1}.wav`
    const outPath = join(dir, file)
    const spoken = normalizeSpokenText(scenes[i].text)
    if (runner.kind === 'piper') {
      await runWithStdin(runner.cmd, [...runner.baseArgs, '--model', runner.modelPath, '--output_file', outPath], spoken)
    } else {
      await runWithStdin(runner.cmd, [...runner.baseArgs, '--output', outPath], spoken)
    }
    const buf = await readFile(outPath)
    clips.push({ offset: offsets[i], b64: buf.toString('base64'), mime: 'audio/wav', file })
  }
  return { clips, note: `Offline neural ${runner.kind} (${voice.name})`, log: '' }
}

/**
 * @param mode "auto" | "edge" | "piper" | "kokoro" | "sapi" | "elevenlabs" | "off"
 */
export async function generateClips(scenes, voice, { mode = 'auto', outDir, apiKey, cache = true, cacheDir } = {}) {
  if (mode === 'off') return null
  const offsets = []
  let acc = 0
  for (const s of scenes) { offsets.push(acc); acc += estimateSeconds(s.text, voice.rate) }

  const dir = outDir || await mkdtemp(join(tmpdir(), 'vidsmith-voice-'))
  const resolvedCache = cache === false ? '' : (cacheDir || join(homedir(), '.vidsmith', 'cache', 'voice'))
  await mkdir(dir, { recursive: true })
  // Remove stale audio clips from any prior run in the same folder
  for (const f of await readdir(dir).catch(() => [])) {
    if (/^scene-\d+\.(wav|mp3)$/i.test(f)) await rm(join(dir, f), { force: true }).catch(() => {})
  }

  let res = null
  if (mode === 'elevenlabs') {
    res = await elevenLabsClips(scenes, voice, offsets, dir, apiKey)
  } else if (mode === 'edge' || mode === 'auto') {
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
  if (!res && (mode === 'auto' || mode === 'piper' || mode === 'kokoro')) {
    const offlineNeural = await detectOfflineNeural()
    if (offlineNeural) {
      res = await offlineNeuralClips(scenes, voice, offsets, dir, offlineNeural).catch(() => null)
    } else if (mode === 'piper' || mode === 'kokoro') {
      throw new Error(`${mode} requested but no local neural TTS binary/model found.`)
    }
  }
  if (!res && mode !== 'elevenlabs') res = await sapiClips(scenes, voice, offsets, dir)
  if (!res) return null

  // Measure actual audio clip durations so captions, screen capture & audio stay 1:1 synced
  let accReal = 0
  const durations = []
  for (let i = 0; i < res.clips.length; i++) {
    const fileBuf = await readFile(join(dir, res.clips[i].file)).catch(() => null)
    let measured = fileBuf ? (res.clips[i].mime === 'audio/wav' ? wavDuration(fileBuf) : mp3Duration(fileBuf)) : 0
    if (!measured) measured = await getAudioDuration(join(dir, res.clips[i].file)).catch(() => 0)
    const dur = Math.max(1.5, measured > 0 ? measured + 0.25 : estimateSeconds(scenes[i].text, voice.rate))
    res.clips[i].offset = accReal
    res.clips[i].duration = dur
    durations.push(dur)
    accReal += dur
  }
  return { ...res, durations, dir }
}
