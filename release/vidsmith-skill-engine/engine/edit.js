// Vidsmith FFmpeg editor — mixes per-scene voiceover clips, burns styled captions,
// and exports universal H.264/AAC MP4 (free, local, zero API keys).
import { execFile, spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

let cachedFfmpegBin = null

function run(cmd, args, timeoutMs = 300000) {
  return new Promise((resolve, reject) => {
    execFile(cmd, args, { timeout: timeoutMs }, (err, stdout, stderr) => {
      if (err) reject(new Error(`${cmd} failed: ${(stderr || stdout || err.message).toString().slice(0, 600)}`))
      else resolve({ stdout: String(stdout || ''), stderr: String(stderr || '') })
    })
  })
}

export async function getFfmpegBin() {
  if (cachedFfmpegBin && (cachedFfmpegBin === 'ffmpeg' || existsSync(cachedFfmpegBin))) {
    return cachedFfmpegBin
  }
  const candidates = []
  if (process.env.FFMPEG_PATH) candidates.push(process.env.FFMPEG_PATH)
  candidates.push('ffmpeg')

  for (const bin of candidates) {
    try {
      await run(bin, ['-version'], 5000)
      cachedFfmpegBin = bin
      return bin
    } catch { /* try next */ }
  }

  for (const py of ['python', 'python3']) {
    try {
      const { stdout } = await run(py, ['-c', 'import imageio_ffmpeg; print(imageio_ffmpeg.get_ffmpeg_exe())'], 8000)
      const exe = stdout.trim().split(/\r?\n/)[0]?.trim()
      if (exe && existsSync(exe)) {
        cachedFfmpegBin = exe
        return exe
      }
    } catch { /* try next */ }
  }
  return null
}

export async function hasFfmpeg() {
  return Boolean(await getFfmpegBin())
}

export async function runFfmpeg(args, timeoutMs = 600000) {
  const bin = await getFfmpegBin()
  if (!bin) throw new Error('ffmpeg not found (install imageio-ffmpeg via pip or winget install Gyan.FFmpeg)')
  return run(bin, args, timeoutMs)
}

export async function getAudioDuration(filePath) {
  const bin = await getFfmpegBin()
  if (!bin) return 0
  return new Promise((resolve) => {
    execFile(bin, ['-i', filePath], { timeout: 8000 }, (_err, _stdout, stderr) => {
      const m = String(stderr || '').match(/Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/)
      if (!m) return resolve(0)
      resolve(Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]))
    })
  })
}

function escapeFfmpegPath(p) {
  return p.replace(/\\/g, '/').replace(/:/g, '\\:').replace(/'/g, "\\'")
}

function subtitleStyle(captionStyle = 'bold') {
  switch (captionStyle) {
    case 'neon':
      return 'FontName=Arial,FontSize=20,Bold=1,PrimaryColour=&H0024FF4D,OutlineColour=&H00000000,BorderStyle=1,Outline=2,Shadow=2,MarginV=42,Alignment=2'
    case 'clean':
      return 'FontName=Arial,FontSize=19,Bold=1,PrimaryColour=&H00FFFFFF,OutlineColour=&H00000000,BorderStyle=1,Outline=2,Shadow=1,MarginV=36,Alignment=2'
    case 'minimal':
      return 'FontName=Arial,FontSize=15,Bold=0,PrimaryColour=&H00F4F4F5,BackColour=&H99111116,BorderStyle=3,Outline=4,Shadow=0,MarginV=28,Alignment=2'
    case 'bold':
    default:
      return 'FontName=Arial,FontSize=21,Bold=1,PrimaryColour=&H00FFFFFF,BackColour=&HCC244DFF,BorderStyle=3,Outline=5,Shadow=0,MarginV=44,Alignment=2'
  }
}

export const LOUDNORM_FILTER = 'loudnorm=I=-14:TP=-1:LRA=11'

function encodeWavPcm16(samples, sampleRate = 44100) {
  const dataSize = samples.length * 2
  const buf = Buffer.alloc(44 + dataSize)
  buf.write('RIFF', 0, 'ascii')
  buf.writeUInt32LE(36 + dataSize, 4)
  buf.write('WAVE', 8, 'ascii')
  buf.write('fmt ', 12, 'ascii')
  buf.writeUInt32LE(16, 16)
  buf.writeUInt16LE(1, 20)
  buf.writeUInt16LE(1, 22)
  buf.writeUInt32LE(sampleRate, 24)
  buf.writeUInt32LE(sampleRate * 2, 28)
  buf.writeUInt16LE(2, 32)
  buf.writeUInt16LE(16, 34)
  buf.write('data', 36, 'ascii')
  buf.writeUInt32LE(dataSize, 40)
  for (let i = 0; i < samples.length; i++) {
    const v = Math.max(-1, Math.min(1, samples[i]))
    buf.writeInt16LE(Math.round(v * 32767), 44 + i * 2)
  }
  return buf
}

/**
 * Synthesizes the same beat/ambient music bed the browser renderer creates,
 * so deterministic frame-stepped MP4 exports keep their soundtrack.
 */
export function synthesizeMusicWav({ music = 'ambient', bpm = 120, durationSec = 0, sceneOffsets = [] } = {}) {
  if (!music || music === 'off' || !(durationSec > 0)) return null
  const sr = 44100
  const n = Math.max(1, Math.ceil(durationSec * sr))
  const mix = new Float32Array(n)

  const addTone = (startSec, durSec, freq, gain, { sweepTo = null, attack = 0.015, decay = 0.3, shape = 'sine' } = {}) => {
    const start = Math.max(0, Math.floor(startSec * sr))
    const total = Math.max(1, Math.floor(durSec * sr))
    const end = Math.min(n, start + total)
    for (let i = start; i < end; i++) {
      const t = (i - start) / sr
      if (t > durSec) break
      const env = t < attack ? t / attack : Math.exp(-(t - attack) / Math.max(0.02, decay) * 4)
      const f = sweepTo ? freq + (sweepTo - freq) * Math.min(1, t / Math.max(0.01, durSec)) : freq
      const phase = 2 * Math.PI * f * t
      const wave = shape === 'triangle' ? (2 / Math.PI) * Math.asin(Math.sin(phase)) : Math.sin(phase)
      mix[i] += wave * gain * env * Math.min(1, (durSec - t) / 0.02)
    }
  }

  if (music === 'beat') {
    const beatSec = 60 / Math.max(60, Math.min(200, Number(bpm) || 120))
    const chord = [261.63, 329.63, 392.0, 493.88]
    let beatIdx = 0
    for (let bt = 0; bt < durationSec - 0.1; bt += beatSec * 2) {
      addTone(bt, 0.3, chord[beatIdx % chord.length], 0.075, { attack: 0.012, decay: 0.28 })
      beatIdx++
    }
    for (const off of sceneOffsets.slice(1)) {
      if (off > 0 && off < durationSec) addTone(off, 0.12, 140, 0.11, { sweepTo: 55, attack: 0.005, decay: 0.1, shape: 'triangle' })
    }
  } else if (music === 'ambient') {
    for (const freq of [130.81, 196.0, 246.94]) {
      const start = Math.floor(0.6 * sr)
      const end = Math.min(n, Math.floor((durationSec - 0.8) * sr))
      for (let i = Math.max(0, start); i < end; i++) {
        const t = i / sr
        const env = Math.min(1, (t - 0.4) / 1.0) * Math.min(1, Math.max(0, durationSec - t) / 1.2)
        const lfo = 0.8 + 0.2 * Math.sin(2 * Math.PI * 0.12 * t + freq)
        mix[i] += Math.sin(2 * Math.PI * freq * t) * 0.038 * env * lfo
      }
    }
  }

  // gentle global fades to avoid clicks
  const fadeIn = Math.min(n, Math.floor(0.2 * sr))
  const fadeOut = Math.min(n, Math.floor(0.5 * sr))
  for (let i = 0; i < fadeIn; i++) mix[i] *= i / fadeIn
  for (let i = 0; i < fadeOut; i++) mix[n - 1 - i] *= i / fadeOut
  return encodeWavPcm16(mix, sr)
}

export async function hasAudioStream(filePath) {
  const bin = await getFfmpegBin()
  if (!bin) return false
  return new Promise((resolve) => {
    execFile(bin, ['-i', filePath], { timeout: 8000 }, (_err, stdout, stderr) => {
      resolve(/Stream\s+#\d+:\d+.*:\s*Audio:/i.test(`${stdout || ''}\n${stderr || ''}`))
    })
  })
}

/**
 * Muxes `inputVideo` + `clips` (from voiceDir) + `srtPath` -> `outMp4`.
 * Applies -14 LUFS / -1 dBTP loudnorm mastering when audio is present.
 */
export async function editVideo({ inputVideo, srtPath, clips = [], voiceDir, captionStyle = 'bold', durationSec, normalizeAudio = true, outMp4, outPreview }) {
  const bin = await getFfmpegBin()
  if (!bin) {
    return { ok: false, reason: 'ffmpeg not found (install imageio-ffmpeg via pip or winget install Gyan.FFmpeg)' }
  }

  const args = ['-y', '-i', inputVideo]
  const validClips = (clips || []).filter((c) => voiceDir && existsSync(join(voiceDir, c.file)))
  for (const c of validClips) {
    args.push('-i', join(voiceDir, c.file))
  }

  const vfParts = ['scale=trunc(iw/2)*2:trunc(ih/2)*2']
  if (srtPath && existsSync(srtPath)) {
    vfParts.push(`subtitles='${escapeFfmpegPath(srtPath)}':force_style='${subtitleStyle(captionStyle)}'`)
  }

  if (validClips.length > 0) {
    const delays = validClips.map((c, i) => {
      const ms = Math.max(0, Math.round((c.offset || 0) * 1000))
      return `[${i + 1}:a]adelay=${ms}|${ms}[a${i}]`
    })
    const mixInputs = validClips.map((_, i) => `[a${i}]`).join('')
    const audioChain = normalizeAudio ? `,${LOUDNORM_FILTER}` : ''
    const filterComplex = `[0:v]${vfParts.join(',')}[vout];${delays.join(';')};${mixInputs}amix=inputs=${validClips.length}:duration=longest:normalize=0${audioChain}[aout]`
    args.push('-filter_complex', filterComplex, '-map', '[vout]', '-map', '[aout]')
  } else {
    args.push('-vf', vfParts.join(','), '-map', '0:v', '-map', '0:a?')
    if (normalizeAudio && await hasAudioStream(inputVideo)) {
      args.push('-af', LOUDNORM_FILTER)
    }
  }

  if (durationSec && durationSec > 0) {
    args.push('-t', String(Math.ceil(durationSec)))
  }

  args.push(
    '-c:v', 'libx264',
    '-preset', 'fast',
    '-crf', '22',
    '-pix_fmt', 'yuv420p',
    '-c:a', 'aac',
    '-b:a', '192k',
    '-movflags', '+faststart',
    outMp4,
  )

  await run(bin, args, 600000)

  if (outPreview && !existsSync(outPreview)) {
    await run(bin, ['-y', '-ss', '1.0', '-i', outMp4, '-vframes', '1', outPreview], 30000).catch(() => {})
  }

  return { ok: true, outMp4 }
}

/**
 * Pipes deterministic JPEG frames from `writeFrames(pushFrame)` into FFmpeg
 * and muxes optional voiceover clips with -14 LUFS mastering directly to MP4.
 */
export async function encodeFramesToMp4({ fps = 30, clips = [], voiceDir, durationSec, musicWav = null, musicTrack = null, outMp4, writeFrames }) {
  const bin = await getFfmpegBin()
  if (!bin) {
    return { ok: false, reason: 'ffmpeg not found (install imageio-ffmpeg via pip or winget install Gyan.FFmpeg)' }
  }

  const tempDir = await mkdtemp(join(tmpdir(), 'vidsmith-mux-'))
  let musicInput = null
  try {
    if (musicWav) {
      musicInput = join(tempDir, 'music.wav')
      await writeFile(musicInput, musicWav)
    } else if (musicTrack && typeof musicTrack === 'object' && musicTrack.b64) {
      const ext = (musicTrack.mime || 'audio/mpeg').includes('wav') ? 'wav'
        : (musicTrack.mime || '').includes('ogg') ? 'ogg' : 'mp3'
      musicInput = join(tempDir, `music.${ext}`)
      await writeFile(musicInput, Buffer.from(musicTrack.b64, 'base64'))
    } else if (typeof musicTrack === 'string' && existsSync(musicTrack)) {
      musicInput = musicTrack
    }

    const args = ['-y', '-f', 'image2pipe', '-vcodec', 'mjpeg', '-framerate', String(fps), '-i', 'pipe:0']
    const validClips = (clips || []).filter((c) => voiceDir && existsSync(join(voiceDir, c.file)))
    for (const c of validClips) {
      args.push('-i', join(voiceDir, c.file))
    }
    let musicIdx = -1
    if (musicInput) {
      musicIdx = 1 + validClips.length
      args.push('-i', musicInput)
    }

    const filterParts = []
    const audioLabels = []
    if (validClips.length > 0) {
      validClips.forEach((c, i) => {
        const ms = Math.max(0, Math.round((c.offset || 0) * 1000))
        filterParts.push(`[${i + 1}:a]adelay=${ms}|${ms}[a${i}]`)
        audioLabels.push(`[a${i}]`)
      })
      if (validClips.length === 1) filterParts.push(`${audioLabels[0]}anull[voice]`)
      else filterParts.push(`${audioLabels.join('')}amix=inputs=${validClips.length}:duration=longest:normalize=0[voice]`)
    }
    if (musicIdx >= 0) {
      const dur = durationSec && durationSec > 0 ? durationSec.toFixed(3) : null
      const fadeStart = dur ? Math.max(0, Number(dur) - 1.2).toFixed(3) : '0'
      const trim = dur ? `atrim=0:${dur},` : ''
      filterParts.push(`[${musicIdx}:a]${trim}volume=0.22,afade=t=out:st=${fadeStart}:d=1.2[music]`)
    }
    const mixVoiceAndMusic = validClips.length > 0 && musicIdx >= 0
    if (mixVoiceAndMusic) {
      filterParts.push(`[voice][music]amix=inputs=2:duration=longest:normalize=0,${LOUDNORM_FILTER}[aout]`)
    } else if (validClips.length > 0) {
      filterParts.push(`[voice]${LOUDNORM_FILTER}[aout]`)
    } else if (musicIdx >= 0) {
      filterParts.push(`[music]${LOUDNORM_FILTER}[aout]`)
    }

    if (filterParts.length > 0) {
      args.push('-filter_complex', filterParts.join(';'), '-map', '0:v', '-map', '[aout]', '-c:a', 'aac', '-b:a', '192k')
    } else {
      args.push('-map', '0:v')
    }

    if (durationSec && durationSec > 0) {
      args.push('-t', String(durationSec.toFixed(3)))
    }

    args.push(
      '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2',
      '-c:v', 'libx264',
      '-preset', 'fast',
      '-crf', '20',
      '-pix_fmt', 'yuv420p',
      '-movflags', '+faststart',
      outMp4,
    )

    return await new Promise((resolve, reject) => {
      const child = spawn(bin, args, { stdio: ['pipe', 'ignore', 'pipe'] })
      let stderr = ''
      child.stderr.on('data', (d) => { stderr = (stderr + d.toString()).slice(-1200) })
      child.on('error', reject)
      child.on('close', (code) => {
        if (code === 0) resolve({ ok: true, outMp4 })
        else reject(new Error(`ffmpeg pipe failed (code ${code}): ${stderr}`))
      })

      const pushFrame = (buf) => new Promise((res) => {
        if (!child.stdin.write(buf)) child.stdin.once('drain', res)
        else res()
      })

      Promise.resolve()
        .then(() => writeFrames(pushFrame))
        .then(() => { child.stdin.end() })
        .catch((err) => {
          try { child.kill('SIGKILL') } catch { /* noop */ }
          reject(err)
        })
    })
  } finally {
    await rm(tempDir, { recursive: true, force: true }).catch(() => {})
  }
}
