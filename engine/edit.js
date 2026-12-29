// Vidsmith FFmpeg editor — mixes per-scene voiceover clips, burns styled captions,
// and exports universal H.264/AAC MP4 (free, local, zero API keys).
import { execFile, spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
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
export async function encodeFramesToMp4({ fps = 30, clips = [], voiceDir, durationSec, outMp4, writeFrames }) {
  const bin = await getFfmpegBin()
  if (!bin) {
    return { ok: false, reason: 'ffmpeg not found (install imageio-ffmpeg via pip or winget install Gyan.FFmpeg)' }
  }

  const args = ['-y', '-f', 'image2pipe', '-vcodec', 'mjpeg', '-framerate', String(fps), '-i', 'pipe:0']
  const validClips = (clips || []).filter((c) => voiceDir && existsSync(join(voiceDir, c.file)))
  for (const c of validClips) {
    args.push('-i', join(voiceDir, c.file))
  }

  if (validClips.length > 0) {
    const delays = validClips.map((c, i) => {
      const ms = Math.max(0, Math.round((c.offset || 0) * 1000))
      return `[${i + 1}:a]adelay=${ms}|${ms}[a${i}]`
    })
    const mixInputs = validClips.map((_, i) => `[a${i}]`).join('')
    args.push(
      '-filter_complex', `${delays.join(';')};${mixInputs}amix=inputs=${validClips.length}:duration=longest:normalize=0,${LOUDNORM_FILTER}[aout]`,
      '-map', '0:v', '-map', '[aout]',
      '-c:a', 'aac', '-b:a', '192k',
    )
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

  return new Promise((resolve, reject) => {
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
}
