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

export const MUSIC_STYLES = ['off', 'ambient', 'beat', 'lofi', 'pulse', 'cinematic', 'chiptune', 'uplift', 'synthwave', 'acoustic']

const midiHz = (midi) => 440 * Math.pow(2, (midi - 69) / 12)

const CHORD_PROGRESSIONS = [
  [0, -3, 5, 3],
  [0, 5, 8, 7],
  [0, -5, 3, 10],
  [0, 7, 5, -2],
]

/**
 * Synthesizes a style-specific music bed for deterministic frame-stepped MP4
 * exports. Each style has its own harmony, rhythm, and timbre; seed shifts key
 * and progression so two videos with the same style still sound different.
 */
export function synthesizeMusicWav({ music = 'ambient', bpm = 120, durationSec = 0, sceneOffsets = [], seed = 0 } = {}) {
  if (!music || music === 'off' || !(durationSec > 0)) return null
  const sr = 44100
  const n = Math.max(1, Math.ceil(durationSec * sr))
  const mix = new Float32Array(n)
  const style = String(music).toLowerCase()
  const safeBpm = Math.max(60, Math.min(200, Number(bpm) || 120))
  const beatSec = 60 / safeBpm
  const s = Number(seed) >>> 0
  let noiseState = (s ^ 0x9e3779b9) >>> 0
  const rand = () => {
    noiseState = (Math.imul(noiseState, 1664525) + 1013904223) >>> 0
    return noiseState / 4294967296 * 2 - 1
  }
  const transpose = (s % 7) - 3
  const progression = CHORD_PROGRESSIONS[Math.floor(s / 7) % CHORD_PROGRESSIONS.length]
  const baseRoot = 48 + transpose

  const addTone = (startSec, durSec, freq, gain, { sweepTo = null, attack = 0.015, decay = 0.3, shape = 'sine', vibrato = 0 } = {}) => {
    const start = Math.max(0, Math.floor(startSec * sr))
    if (start >= n) return
    const total = Math.max(1, Math.floor(durSec * sr))
    const end = Math.min(n, start + total)
    for (let i = start; i < end; i++) {
      const t = (i - start) / sr
      if (t > durSec) break
      const env = t < attack ? t / attack : Math.exp(-(t - attack) / Math.max(0.02, decay) * 4)
      const f = (sweepTo ? freq + (sweepTo - freq) * Math.min(1, t / Math.max(0.01, durSec)) : freq) * (1 + vibrato * Math.sin(2 * Math.PI * 5.2 * t))
      const phase = 2 * Math.PI * f * t
      let wave
      if (shape === 'triangle') wave = (2 / Math.PI) * Math.asin(Math.sin(phase))
      else if (shape === 'square') wave = Math.sin(phase) >= 0 ? 0.72 : -0.72
      else if (shape === 'saw') wave = 2 * ((phase / (2 * Math.PI)) % 1) - 1
      else wave = Math.sin(phase)
      mix[i] += wave * gain * env * Math.min(1, (durSec - t) / 0.02)
    }
  }

  const addNoise = (startSec, durSec, gain, { decay = 0.05, attack = 0.002 } = {}) => {
    const start = Math.max(0, Math.floor(startSec * sr))
    if (start >= n) return
    const end = Math.min(n, start + Math.max(1, Math.floor(durSec * sr)))
    for (let i = start; i < end; i++) {
      const t = (i - start) / sr
      const env = t < attack ? t / attack : Math.exp(-(t - attack) / Math.max(0.01, decay) * 4)
      mix[i] += rand() * gain * env
    }
  }

  const addRiser = (endSec, durSec, gain = 0.04) => {
    if (!(endSec > 0 && endSec <= durationSec) || !(durSec > 0.04)) return
    const startSec = Math.max(0, endSec - durSec)
    const start = Math.max(0, Math.floor(startSec * sr))
    const end = Math.min(n, Math.floor(endSec * sr))
    const len = end - start
    if (len <= 1) return
    for (let i = 0; i < len; i++) {
      const p = i / len
      const t = i / sr
      const env = p * p * (1 - Math.pow(p, 16))
      const freq = 180 + 860 * p * p
      const tone = Math.sin(2 * Math.PI * freq * t) * 0.6
      const air = rand() * 0.4
      mix[start + i] += (tone + air) * gain * env
    }
  }

  const addImpact = (atSec, gain = 0.06) => {
    if (!(atSec >= 0 && atSec < durationSec)) return
    addTone(atSec, 0.32, 92, gain, { sweepTo: 36, attack: 0.006, decay: 0.2, shape: 'sine' })
    addNoise(atSec, 0.16, gain * 0.45, { attack: 0.002, decay: 0.08 })
  }

  const chordAt = (bar, minor = true) => {
    const root = baseRoot + progression[((bar % progression.length) + progression.length) % progression.length]
    return {
      root,
      notes: [root + 12, root + (minor ? 15 : 16), root + 19, root + (minor ? 22 : 23)],
    }
  }
  const cutTick = (off, gain = 0.11) => {
    if (!(off > 0 && off < durationSec)) return
    addRiser(off, Math.min(0.34, Math.max(0.18, beatSec * 0.6)), gain * 0.42)
    addTone(off, 0.14, 150, gain, { sweepTo: 48, attack: 0.004, decay: 0.11, shape: 'sine' })
    addTone(off, 0.3, 96, gain * 0.65, { sweepTo: 38, attack: 0.006, decay: 0.2, shape: 'sine' })
  }

  if (style === 'ambient') {
    const root = midiHz(baseRoot)
    const tones = [root, root * 1.5, root * 2.01, root * 2.5]
    for (const freq of tones) {
      const start = Math.floor(0.5 * sr)
      const end = Math.min(n, Math.floor((durationSec - 0.7) * sr))
      for (let i = Math.max(0, start); i < end; i++) {
        const t = i / sr
        const env = Math.min(1, (t - 0.4) / 1.0) * Math.min(1, Math.max(0, durationSec - t) / 1.2)
        const lfo = 0.78 + 0.22 * Math.sin(2 * Math.PI * (0.08 + freq * 0.0002) * t + freq)
        mix[i] += Math.sin(2 * Math.PI * freq * t) * 0.036 * env * lfo
      }
    }
    const scale = [0, 3, 5, 7, 10, 12, 15, 17]
    for (let t = 1.4; t < durationSec - 0.5; t += 2.8) {
      const note = root * 4 * Math.pow(2, scale[Math.floor(rand() * scale.length) / 12])
      addTone(t, 1.6, note, 0.028, { attack: 0.04, decay: 0.9, shape: 'sine' })
    }
    sceneOffsets.slice(1).forEach((off) => addRiser(off, 0.5, 0.028))
  } else if (style === 'beat') {
    const barSec = beatSec * 4
    const bars = Math.ceil(durationSec / barSec)
    const sixteenth = beatSec / 4
    for (let bar = 0; bar < bars; bar++) {
      const tBar = bar * barSec
      if (tBar >= durationSec) break
      const chord = chordAt(bar, true)
      for (let b = 0; b < 4; b++) {
        const t = tBar + b * beatSec
        if (t >= durationSec) break
        if (b === 0 || b === 2) addTone(t, 0.22, 130, 0.17, { sweepTo: 46, attack: 0.004, decay: 0.12, shape: 'sine' })
        if (b === 1 || b === 3) addNoise(t, 0.09, 0.042, { attack: 0.002, decay: 0.055 })
        if (b === 1 || b === 3) addNoise(t + beatSec * 0.5, 0.028, 0.016, { attack: 0.001, decay: 0.02 })
        for (let e = 0; e < 2; e++) {
          const te = t + e * beatSec * 0.5
          if (te < durationSec) addTone(te, beatSec * 0.42, midiHz(chord.root - 12), 0.052, { attack: 0.012, decay: 0.16, shape: 'triangle' })
        }
      }
      chord.notes.slice(0, 3).forEach((note, i) => {
        addTone(tBar, beatSec * 1.6, midiHz(note), 0.032, { attack: 0.025, decay: 0.55, shape: 'saw' })
        addTone(tBar + beatSec * 0.02, beatSec * 1.4, midiHz(note + 12), 0.012 * (i + 1), { attack: 0.02, decay: 0.4, shape: 'triangle' })
      })
      // shimmering hi-hats and syncopated pluck keep the bed driving
      for (let h = 0; h < 16; h++) {
        const th = tBar + h * sixteenth
        if (th >= durationSec) break
        if (h % 2 === 1) addNoise(th, 0.02, 0.011, { attack: 0.001, decay: 0.014 })
        if (h === 6 || h === 14) addNoise(th, 0.06, 0.018, { attack: 0.002, decay: 0.04 })
      }
      addTone(tBar + beatSec * 2.5, beatSec * 0.5, midiHz(chord.notes[2] + 12), 0.018, { attack: 0.005, decay: 0.22, shape: 'triangle' })
      addTone(tBar + beatSec * 3.5, beatSec * 0.5, midiHz(chord.notes[1] + 12), 0.016, { attack: 0.005, decay: 0.22, shape: 'triangle' })
    }
    sceneOffsets.slice(1).forEach((off) => cutTick(off, 0.13))
  } else if (style === 'lofi') {
    const swing = beatSec * 0.58
    const barSec = beatSec * 4
    const bars = Math.ceil(durationSec / barSec)
    for (let bar = 0; bar < bars; bar++) {
      const tBar = bar * barSec
      if (tBar >= durationSec) break
      const chord = chordAt(bar, true)
      chord.notes.forEach((note, i) => {
        addTone(tBar + i * 0.018, beatSec * 3.2, midiHz(note), 0.04, { attack: 0.06, decay: 0.9, shape: 'triangle', vibrato: 0.0015 })
        addTone(tBar + i * 0.018 + 0.011, beatSec * 3.0, midiHz(note), 0.016, { attack: 0.08, decay: 0.8, shape: 'sine', vibrato: 0.001 })
      })
      for (let b = 0; b < 4; b++) {
        const t = tBar + b * beatSec
        if (t >= durationSec) break
        if (b === 0 || b === 2) addTone(t, 0.24, 105, 0.13, { sweepTo: 44, attack: 0.008, decay: 0.13, shape: 'sine' })
        if (b === 1 || b === 3) addNoise(t, 0.16, 0.038, { attack: 0.003, decay: 0.075 })
        addNoise(t, 0.03, 0.014, { attack: 0.001, decay: 0.018 })
        addNoise(t + swing, 0.025, 0.010, { attack: 0.001, decay: 0.015 })
        if (b === 1 || b === 3) addTone(t + swing, beatSec * 0.45, midiHz(chord.root - 5), 0.038, { attack: 0.02, decay: 0.2, shape: 'triangle' })
      }
      addTone(tBar, beatSec * 2.4, midiHz(chord.root - 12), 0.048, { attack: 0.04, decay: 0.6, shape: 'sine' })
      addTone(tBar + beatSec * 2.5, beatSec * 1.4, midiHz(chord.root - 5), 0.034, { attack: 0.04, decay: 0.5, shape: 'sine' })
    }
    // vinyl crackle
    for (let t = 0.2; t < durationSec - 0.2; t += 0.22) addNoise(t, 0.015, 0.006, { attack: 0.001, decay: 0.006 })
    sceneOffsets.slice(1).forEach((off) => cutTick(off, 0.07))
  } else if (style === 'pulse') {
    const barSec = beatSec * 4
    const bars = Math.ceil(durationSec / barSec)
    const sixteenth = beatSec / 4
    const arp = [0, 7, 12, 15, 12, 7, 3, 7]
    for (let bar = 0; bar < bars; bar++) {
      const tBar = bar * barSec
      if (tBar >= durationSec) break
      const chord = chordAt(bar, true)
      addTone(tBar, barSec * 1.05, midiHz(chord.root), 0.022, { attack: 0.2, decay: 1.4, shape: 'saw' })
      addTone(tBar, barSec * 1.05, midiHz(chord.notes[1]), 0.016, { attack: 0.25, decay: 1.2, shape: 'sine' })
      addTone(tBar, barSec * 1.02, midiHz(chord.notes[2] + 12), 0.012, { attack: 0.3, decay: 1.2, shape: 'sine', vibrato: 0.002 })
      for (let step = 0; step < 16; step++) {
        const t = tBar + step * sixteenth
        if (t >= durationSec) break
        if (step % 4 === 0) addTone(t, 0.18, 120, 0.14, { sweepTo: 46, attack: 0.004, decay: 0.1, shape: 'sine' })
        if (step % 2 === 1) addNoise(t, 0.022, 0.014, { attack: 0.001, decay: 0.015 })
        if (step % 2 === 0) addTone(t, sixteenth * 1.5, midiHz(chord.root + 12 + arp[step % arp.length]), 0.026, { attack: 0.006, decay: 0.11, shape: 'square' })
        if (step % 4 === 2) addTone(t, sixteenth * 1.8, midiHz(chord.root), 0.05, { attack: 0.008, decay: 0.14, shape: 'saw' })
        if (step % 8 === 4) addNoise(t, 0.07, 0.02, { attack: 0.002, decay: 0.035 })
        if (step === 14) addTone(t, sixteenth * 2, midiHz(chord.notes[3] + 12), 0.018, { attack: 0.005, decay: 0.16, shape: 'triangle' })
      }
    }
    sceneOffsets.slice(1).forEach((off) => cutTick(off, 0.1))
  } else if (style === 'cinematic') {
    const root = midiHz(baseRoot - 12)
    const start = Math.floor(0.3 * sr)
    const end = Math.min(n, Math.floor((durationSec - 0.6) * sr))
    for (let i = Math.max(0, start); i < end; i++) {
      const t = i / sr
      const env = Math.min(1, (t - 0.2) / 1.4) * Math.min(1, Math.max(0, durationSec - t) / 1.5)
      mix[i] += (Math.sin(2 * Math.PI * root * t) * 0.045 + Math.sin(2 * Math.PI * root * 1.5 * t) * 0.02) * env
    }
    const barSec = Math.max(2.4, beatSec * 4)
    const bars = Math.ceil(durationSec / barSec)
    for (let bar = 0; bar < bars; bar++) {
      const tBar = bar * barSec
      if (tBar >= durationSec - 0.3) break
      const chord = chordAt(bar, true)
      chord.notes.forEach((note, i) => {
        addTone(tBar, Math.min(barSec * 1.15, durationSec - tBar), midiHz(note), 0.03, { attack: 0.6, decay: 1.5, shape: i % 2 ? 'sine' : 'triangle', vibrato: 0.002 })
      })
      if (bar % 2 === 0) addTone(tBar, 0.5, 72, 0.14, { sweepTo: 38, attack: 0.02, decay: 0.32, shape: 'sine' })
    }
    sceneOffsets.slice(1).forEach((off) => {
      if (off > 0 && off < durationSec) {
        addRiser(off, 0.55, 0.035)
        addTone(off, 0.45, 86, 0.12, { sweepTo: 36, attack: 0.015, decay: 0.3, shape: 'sine' })
        addImpact(off, 0.05)
        addNoise(off, 0.4, 0.02, { attack: 0.05, decay: 0.18 })
      }
    })
    for (let t = 2.0; t < durationSec - 1.0; t += 4.2) {
      addTone(t, 1.4, midiHz(baseRoot + 24 + progression[(Math.floor(t / 4.2)) % progression.length]), 0.022, { attack: 0.05, decay: 0.8, shape: 'sine' })
    }
  } else if (style === 'chiptune') {
    const barSec = beatSec * 4
    const bars = Math.ceil(durationSec / barSec)
    const sixteenth = beatSec / 4
    const arp = [0, 4, 7, 12, 7, 4, 0, 7, 3, 7, 10, 12, 10, 7, 3, 0]
    for (let bar = 0; bar < bars; bar++) {
      const tBar = bar * barSec
      if (tBar >= durationSec) break
      const chord = chordAt(bar, false)
      for (let step = 0; step < 16; step++) {
        const t = tBar + step * sixteenth
        if (t >= durationSec) break
        addTone(t, sixteenth * 1.1, midiHz(chord.root + 24 + arp[(step + bar * 3) % arp.length]), 0.028, { attack: 0.003, decay: 0.045, shape: 'square' })
        if (step % 4 === 0 || step % 4 === 2) addTone(t, beatSec * 0.35, midiHz(chord.root - 12), 0.055, { attack: 0.004, decay: 0.15, shape: 'triangle' })
        if (step % 8 === 4) addNoise(t, 0.08, 0.036, { attack: 0.001, decay: 0.045 })
        if (step % 2 === 1) addNoise(t, 0.018, 0.012, { attack: 0.001, decay: 0.012 })
        if (step % 8 === 6) addTone(t, sixteenth * 2.2, midiHz(chord.notes[2] + 12), 0.014, { attack: 0.004, decay: 0.18, shape: 'triangle' })
      }
    }
    sceneOffsets.slice(1).forEach((off) => cutTick(off, 0.1))
  } else if (style === 'uplift') {
    const barSec = beatSec * 4
    const bars = Math.ceil(durationSec / barSec)
    const pluckPattern = [0, 2, 1, 2, 0, 2, 1, 3]
    for (let bar = 0; bar < bars; bar++) {
      const tBar = bar * barSec
      if (tBar >= durationSec) break
      const chord = chordAt(bar, false)
      for (let step = 0; step < 8; step++) {
        const t = tBar + step * (beatSec * 0.5)
        if (t >= durationSec) break
        const note = chord.notes[pluckPattern[step] % chord.notes.length]
        addTone(t, beatSec * 0.75, midiHz(note + 12), 0.034, { attack: 0.004, decay: 0.2, shape: 'triangle' })
        if (step % 2 === 0) addTone(t, beatSec * 0.42, midiHz(chord.root - 12), 0.048, { attack: 0.01, decay: 0.14, shape: 'sine' })
        if (step === 2 || step === 6) addNoise(t, 0.09, 0.03, { attack: 0.002, decay: 0.045 })
        if (step === 2 || step === 6) addNoise(t + 0.008, 0.14, 0.024, { attack: 0.003, decay: 0.06 })
        if (step % 2 === 1) addNoise(t, 0.02, 0.012, { attack: 0.001, decay: 0.015 })
        if (step === 0 || step === 4) addTone(t, 0.16, 118, 0.1, { sweepTo: 48, attack: 0.004, decay: 0.09, shape: 'sine' })
        if (step % 2 === 0) addTone(t, beatSec * 0.32, midiHz(chord.root - 24), 0.036, { attack: 0.01, decay: 0.12, shape: 'triangle' })
      }
      addTone(tBar, barSec * 1.02, midiHz(chord.notes[0]), 0.018, { attack: 0.15, decay: 1.1, shape: 'sine' })
    }
    sceneOffsets.slice(1).forEach((off) => cutTick(off, 0.08))
  } else if (style === 'synthwave') {
    const barSec = beatSec * 4
    const bars = Math.ceil(durationSec / barSec)
    const sixteenth = beatSec / 4
    const arp = [0, 3, 7, 10, 12, 10, 7, 3]
    for (let bar = 0; bar < bars; bar++) {
      const tBar = bar * barSec
      if (tBar >= durationSec) break
      const chord = chordAt(bar, true)
      for (let step = 0; step < 16; step++) {
        const t = tBar + step * sixteenth
        if (t >= durationSec) break
        addTone(t, sixteenth * 1.4, midiHz(chord.notes[0] + 12 + arp[step % arp.length]), 0.016, { attack: 0.004, decay: 0.08, shape: 'saw' })
        if (step % 2 === 0) addTone(t, beatSec * 0.42, midiHz(chord.root - 24 + (step % 4 === 2 ? 7 : 0)), 0.042, { attack: 0.008, decay: 0.12, shape: 'saw' })
        if (step % 8 === 0 || step % 8 === 4) addTone(t, 0.16, 120, 0.11, { sweepTo: 44, attack: 0.003, decay: 0.1, shape: 'sine' })
        if (step % 8 === 4) {
          addNoise(t, 0.12, 0.034, { attack: 0.002, decay: 0.07 })
          addNoise(t + 0.01, 0.18, 0.022, { attack: 0.003, decay: 0.09 })
        }
        if (step % 2 === 1) addNoise(t, 0.018, 0.008, { attack: 0.001, decay: 0.012 })
      }
      addTone(tBar, barSec * 1.02, midiHz(chord.notes[0]), 0.015, { attack: 0.2, decay: 1.0, shape: 'saw', vibrato: 0.002 })
    }
    sceneOffsets.slice(1).forEach((off) => cutTick(off, 0.1))
  } else if (style === 'acoustic') {
    const barSec = beatSec * 4
    const bars = Math.ceil(durationSec / barSec)
    const strings = [0, 2, 1, 3, 2, 1, 3, 2]
    for (let bar = 0; bar < bars; bar++) {
      const tBar = bar * barSec
      if (tBar >= durationSec) break
      const chord = chordAt(bar, false)
      for (let step = 0; step < 8; step++) {
        const t = tBar + step * beatSec * 0.5
        if (t >= durationSec) break
        const note = chord.notes[strings[step] % chord.notes.length]
        addTone(t, beatSec * 0.7, midiHz(note), 0.03, { attack: 0.004, decay: 0.26, shape: 'triangle', vibrato: 0.8 })
        if (step % 2 === 0) addTone(t + 0.01, beatSec * 0.55, midiHz(note + 12), 0.012, { attack: 0.005, decay: 0.3, shape: 'sine' })
        if (step === 0 || step === 4) addTone(t, beatSec * 1.6, midiHz(chord.root - 12), 0.038, { attack: 0.02, decay: 0.5, shape: 'sine' })
      }
      if (bar % 2 === 0) addNoise(tBar + beatSec * 3.5, 0.1, 0.016, { attack: 0.002, decay: 0.05 })
    }
    sceneOffsets.slice(1).forEach((off) => cutTick(off, 0.06))
  } else {
    // Unknown style falls back to ambient
    return synthesizeMusicWav({ music: 'ambient', bpm, durationSec, sceneOffsets, seed })
  }

  // gentle global fades to avoid clicks
  const fadeIn = Math.min(n, Math.floor(0.2 * sr))
  const fadeOut = Math.min(n, Math.floor(0.6 * sr))
  for (let i = 0; i < fadeIn; i++) mix[i] *= i / fadeIn
  for (let i = 0; i < fadeOut; i++) mix[n - 1 - i] *= i / fadeOut
  return encodeWavPcm16(mix, sr)
}

/**
 * Synthesizes quiet SFX ONLY for clicks, reveals, and the final CTA.
 */
export function synthesizeSfxEventsWav({ durationSec = 0, clicks = [], reveals = [], ctaTime = null } = {}) {
  if (!(durationSec > 0)) return null
  const hasAny = (clicks && clicks.length) || (reveals && reveals.length) || (ctaTime !== null && ctaTime >= 0)
  if (!hasAny) return null
  const sr = 44100
  const n = Math.max(1, Math.ceil(durationSec * sr))
  const mix = new Float32Array(n)
  let noiseState = 0x51f15e
  const rand = () => {
    noiseState = (Math.imul(noiseState, 1664525) + 1013904223) >>> 0
    return noiseState / 4294967296 * 2 - 1
  }

  const addChime = (startSec, durSec, f0, f1, gain) => {
    const start = Math.max(0, Math.floor(startSec * sr))
    if (start >= n) return
    const end = Math.min(n, start + Math.max(1, Math.floor(durSec * sr)))
    for (let i = start; i < end; i++) {
      const t = (i - start) / sr
      const p = Math.min(1, t / Math.max(0.01, durSec))
      const env = (t < 0.004 ? t / 0.004 : Math.exp(-(t - 0.004) / Math.max(0.015, durSec * 0.45) * 4)) * (1 - p * 0.2)
      const freq = f0 + (f1 - f0) * p
      mix[i] += Math.sin(2 * Math.PI * freq * t) * gain * env
    }
  }

  const addWhoosh = (startSec, durSec, gain) => {
    const start = Math.max(0, Math.floor(startSec * sr))
    if (start >= n) return
    const len = Math.max(1, Math.min(n - start, Math.floor(durSec * sr)))
    let lp = 0
    for (let i = 0; i < len; i++) {
      const p = i / len
      const env = Math.pow(Math.sin(Math.PI * p), 1.4)
      const cut = 0.12 + 0.8 * p
      lp += (rand() - lp) * cut
      mix[start + i] += lp * gain * env
    }
  }

  const addThump = (startSec, gain) => {
    const start = Math.max(0, Math.floor(startSec * sr))
    if (start >= n) return
    const len = Math.max(1, Math.min(n - start, Math.floor(0.22 * sr)))
    for (let i = 0; i < len; i++) {
      const t = i / sr
      const p = t / 0.22
      const env = Math.exp(-t * 16)
      const freq = 96 - 52 * Math.min(1, p * 2)
      mix[start + i] += Math.sin(2 * Math.PI * freq * t) * gain * env
    }
  }

  for (const t of (clicks || [])) {
    if (Number.isFinite(t) && t >= 0 && t < durationSec) {
      addChime(t, 0.032, 1180, 420, 0.06)
      addWhoosh(t, 0.018, 0.02)
    }
  }
  for (const t of (reveals || [])) {
    if (Number.isFinite(t) && t > 0 && t < durationSec) {
      addWhoosh(t - 0.16, 0.3, 0.036)
      addChime(t, 0.12, 480, 740, 0.04)
      addThump(t, 0.028)
    }
  }
  if (Number.isFinite(ctaTime) && ctaTime >= 0 && ctaTime < durationSec) {
    addWhoosh(ctaTime - 0.22, 0.38, 0.04)
    addThump(ctaTime, 0.045)
    addChime(ctaTime, 0.26, 523.25, 523.25, 0.045)
    addChime(ctaTime + 0.05, 0.26, 659.25, 659.25, 0.04)
    addChime(ctaTime + 0.1, 0.3, 783.99, 783.99, 0.032)
    addChime(ctaTime + 0.16, 0.34, 1046.5, 1046.5, 0.022)
  }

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
export async function encodeFramesToMp4({ fps = 30, clips = [], voiceDir, durationSec, musicWav = null, musicTrack = null, sfxWav = null, musicVolume = 0.22, sfxVolume = 0.45, sfx = true, outMp4, writeFrames }) {
  const bin = await getFfmpegBin()
  if (!bin) {
    return { ok: false, reason: 'ffmpeg not found (install imageio-ffmpeg via pip or winget install Gyan.FFmpeg)' }
  }

  const tempDir = await mkdtemp(join(tmpdir(), 'vidsmith-mux-'))
  const safeMusicVol = Number.isFinite(Number(musicVolume)) ? Math.max(0, Math.min(1.5, Number(musicVolume))) : 0.22
  const safeSfxVol = Number.isFinite(Number(sfxVolume)) ? Math.max(0, Math.min(1.5, Number(sfxVolume))) : 0.45
  let musicInput = null
  let sfxInput = null
  try {
    if (safeMusicVol <= 0) {
      // muted music bed
    } else if (musicWav) {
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
    if (sfx !== false && safeSfxVol > 0 && sfxWav) {
      sfxInput = join(tempDir, 'sfx.wav')
      await writeFile(sfxInput, sfxWav)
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
    let sfxIdx = -1
    if (sfxInput) {
      sfxIdx = 1 + validClips.length + (musicInput ? 1 : 0)
      args.push('-i', sfxInput)
    }

    const filterParts = []
    const audioLabels = []
    if (validClips.length > 0) {
      validClips.forEach((c, i) => {
        const ms = Math.max(0, Math.round((c.offset || 0) * 1000))
        // Clips are already trimmed and pause-tightened by voice.js; only pad
        // them onto the timeline here (silenceremove here used to drop speech).
        filterParts.push(`[${i + 1}:a]adelay=${ms}|${ms}[a${i}]`)
        audioLabels.push(`[a${i}]`)
      })
      if (validClips.length === 1) filterParts.push(`${audioLabels[0]}anull[voice]`)
      else filterParts.push(`${audioLabels.join('')}amix=inputs=${validClips.length}:duration=longest:normalize=0[voice]`)
    }
    if (musicIdx >= 0) {
      const dur = durationSec && durationSec > 0 ? durationSec.toFixed(3) : null
      const fadeDur = 0.45
      const fadeStart = dur ? Math.max(0, Number(dur) - fadeDur).toFixed(3) : '0'
      const trim = dur ? `atrim=0:${dur},` : ''
      filterParts.push(`[${musicIdx}:a]${trim}volume=${safeMusicVol.toFixed(3)},afade=t=out:st=${fadeStart}:d=${fadeDur}[music]`)
    }
    if (sfxIdx >= 0) {
      const dur = durationSec && durationSec > 0 ? durationSec.toFixed(3) : null
      const trim = dur ? `atrim=0:${dur},` : ''
      filterParts.push(`[${sfxIdx}:a]${trim}volume=${safeSfxVol.toFixed(3)}[sfx]`)
    }

    const finalInputs = []
    const mixVoiceAndMusic = validClips.length > 0 && musicIdx >= 0
    if (mixVoiceAndMusic) {
      filterParts.push(`[voice]asplit=2[vmain][vsc]`)
      filterParts.push(`[music][vsc]sidechaincompress=threshold=0.02:ratio=6:attack=20:release=250[ducked]`)
      finalInputs.push('[vmain]', '[ducked]')
    } else if (validClips.length > 0) {
      finalInputs.push('[voice]')
    } else if (musicIdx >= 0) {
      finalInputs.push('[music]')
    }
    if (sfxIdx >= 0) finalInputs.push('[sfx]')

    if (finalInputs.length > 1) {
      filterParts.push(`${finalInputs.join('')}amix=inputs=${finalInputs.length}:duration=longest:normalize=0,${LOUDNORM_FILTER},alimiter=limit=0.89[aout]`)
    } else if (finalInputs.length === 1) {
      filterParts.push(`${finalInputs[0]}${LOUDNORM_FILTER},alimiter=limit=0.89[aout]`)
    }

    if (filterParts.length > 0) {
      args.push('-filter_complex', filterParts.join(';'), '-map', '0:v', '-map', '[aout]', '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-ac', '2')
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
