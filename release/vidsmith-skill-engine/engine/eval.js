// Vidsmith real evaluator — probes rendered MP4 streams, checks audio loudness,
// extracts start/mid/end frames from the MP4, and audits script & visual config for AI slop.
import { execFile } from 'node:child_process'
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { getFfmpegBin, runFfmpeg, LOUDNORM_FILTER } from './edit.js'
import { EVIDENCE_KINDS, estimateSeconds } from './brain.js'
import { getVideoType } from './types/index.js'
import { videoSize } from './render.js'

const PLACEHOLDER_RE = /\b(Vector DB|Manual setup & guesswork|Automated & repeatable|Verified on first run|Scanning environment and policies|Zero manual stitching|Zero manual cuts|Lorem ipsum|TODO)\b/i

const AI_BUZZWORDS = [
  'unlock', 'seamless', 'seamlessly', 'game-changer', 'game changer',
  'elevate', 'revolutionize', 'supercharge', 'delve', 'tapestry',
  'unleash', 'next-level', 'next level', 'empower', 'synergy',
  'transformative', 'cutting-edge', 'cutting edge',
]

export function auditPace(scenes = [], rate = 1) {
  const slow = []
  scenes.forEach((s, i) => {
    const est = estimateSeconds(s.text || '', rate)
    if (est > 12) slow.push(`Scene ${i + 1} (~${Math.round(est)}s)`)
  })
  return slow
}

export function auditContinuity(scenes = [], rate = 1) {
  const issues = []
  for (let i = 0; i < scenes.length; i++) {
    const words = String(scenes[i].text || '').trim().split(/\s+/).filter(Boolean).length
    if (words < 2) issues.push(`Scene ${i + 1} too short (${words} word)`)
    const dur = estimateSeconds(scenes[i].text || '', rate)
    if (dur < 1.0) issues.push(`Scene ${i + 1} flash cut (${dur.toFixed(1)}s)`)
  }
  return issues
}

function expectedDimensions(format, quality) {
  return videoSize(format || '16:9', quality || '720p')
}

function probeRaw(bin, filePath) {
  return new Promise((resolve) => {
    execFile(bin, ['-i', filePath], { timeout: 15000 }, (_err, stdout, stderr) => {
      resolve(`${stdout || ''}\n${stderr || ''}`)
    })
  })
}

function detectVolume(bin, filePath) {
  return new Promise((resolve) => {
    execFile(bin, ['-i', filePath, '-af', 'volumedetect', '-f', 'null', '-'], { timeout: 30000 }, (_err, stdout, stderr) => {
      const text = `${stdout || ''}\n${stderr || ''}`
      const meanM = text.match(/mean_volume:\s*([-\d.]+)\s*dB/i)
      const maxM = text.match(/max_volume:\s*([-\d.]+)\s*dB/i)
      resolve({
        meanDb: meanM ? Number(meanM[1]) : null,
        maxDb: maxM ? Number(maxM[1]) : null,
      })
    })
  })
}

function measureLoudness(bin, filePath) {
  return new Promise((resolve) => {
    execFile(bin, ['-i', filePath, '-af', `${LOUDNORM_FILTER}:print_format=json`, '-f', 'null', '-'], { timeout: 30000 }, (_err, stdout, stderr) => {
      const text = `${stdout || ''}\n${stderr || ''}`
      const jsonM = text.match(/\{[\s\S]*"input_i"[\s\S]*?\}/)
      if (!jsonM) return resolve(null)
      try {
        const data = JSON.parse(jsonM[0])
        resolve({
          inputI: Number(data.input_i),
          inputTp: Number(data.input_tp),
          outputI: Number(data.output_i),
          targetOffset: Number(data.target_offset),
        })
      } catch {
        resolve(null)
      }
    })
  })
}

function detectStaticHolds(bin, filePath, minSec = 3.0) {
  return new Promise((resolve) => {
    execFile(bin, ['-i', filePath, '-vf', `freezedetect=n=0.001:d=${minSec}`, '-f', 'null', '-'], { timeout: 30000 }, (_err, stdout, stderr) => {
      const text = `${stdout || ''}\n${stderr || ''}`
      const matches = [...text.matchAll(/freeze_duration:\s*([\d.]+)/g)].map((m) => Number(m[1]))
      resolve(matches)
    })
  })
}

function detectSilenceGaps(bin, filePath, minSec = 0.7) {
  return new Promise((resolve) => {
    execFile(bin, ['-i', filePath, '-af', `silencedetect=noise=-45dB:d=${minSec}`, '-f', 'null', '-'], { timeout: 30000 }, (_err, stdout, stderr) => {
      const text = `${stdout || ''}\n${stderr || ''}`
      const matches = [...text.matchAll(/silence_duration:\s*([\d.]+)/g)].map((m) => Number(m[1]))
      resolve(matches)
    })
  })
}

export async function visionReviewFrames(framePaths = [], storyboard = null) {
  const apiKey = process.env.OPENAI_API_KEY || ''
  if (!apiKey || !framePaths.length) {
    return { available: false, reason: 'No vision model API key configured (offline mode)', fix: null }
  }
  try {
    const imgs = []
    for (const p of framePaths.slice(0, 4)) {
      const b64 = (await readFile(p)).toString('base64')
      imgs.push({ type: 'image_url', image_url: { url: `data:image/png;base64,${b64}`, detail: 'low' } })
    }
    const res = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: 'gpt-4o-mini',
        max_tokens: 250,
        messages: [{
          role: 'user',
          content: [
            { type: 'text', text: 'Inspect these video frames for clipped text, overlapping text, empty cards, or repeated layouts. Reply in JSON: {"ok": boolean, "issue": string, "sceneIndex": number, "suggestedOnScreenText": string}.' },
            ...imgs,
          ],
        }],
      }),
    })
    if (!res.ok) return { available: false, reason: `HTTP ${res.status}`, fix: null }
    const data = await res.json()
    const raw = data.choices?.[0]?.message?.content || '{}'
    const m = raw.match(/\{[\s\S]*\}/)
    const parsed = m ? JSON.parse(m[0]) : { ok: true }
    return {
      available: true,
      ok: Boolean(parsed.ok),
      issue: parsed.issue || '',
      fix: !parsed.ok && Number.isInteger(parsed.sceneIndex) ? parsed : null,
      storyboardScenes: storyboard?.scenes?.length || 0,
    }
  } catch (e) {
    return { available: false, reason: e.message, fix: null }
  }
}

export async function evaluateOutput(outDir) {
  const checks = []
  const add = (name, status, detail) => checks.push({ name, status, detail })

  let project = null
  const projectPath = join(outDir, 'project.json')
  if (existsSync(projectPath)) {
    try {
      project = JSON.parse(await readFile(projectPath, 'utf8'))
      add('project.json', 'PASS', 'Loaded project metadata')
    } catch (e) {
      add('project.json', 'FAIL', `Invalid JSON: ${e.message}`)
    }
  } else {
    add('project.json', 'FAIL', 'Missing project.json')
  }

  const mp4Path = join(outDir, 'video.mp4')
  const webmPath = join(outDir, 'video.webm')
  const videoPath = existsSync(mp4Path) ? mp4Path : (existsSync(webmPath) ? webmPath : '')
  const videoName = videoPath ? videoPath.split(/[\\/]/).pop() : 'video.mp4'
  const bin = await getFfmpegBin()
  let durationSec = 0
  const frames = []

  if (!videoPath) {
    add('mp4-exists', 'FAIL', 'video.mp4 and video.webm are missing')
  } else {
    const st = await stat(videoPath)
    if (st.size < 10240) {
      add('mp4-size', 'FAIL', `${videoName} too small (${st.size} bytes)`)
    } else {
      add('mp4-size', 'PASS', `${videoName}: ${(st.size / 1024).toFixed(1)} KB`)
    }

    if (!bin) {
      add('ffmpeg-probe', 'WARN', 'ffmpeg binary not found; cannot probe streams')
    } else {
      const info = await probeRaw(bin, videoPath)
      const durM = info.match(/Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/)
      durationSec = durM ? Number(durM[1]) * 3600 + Number(durM[2]) * 60 + Number(durM[3]) : 0
      if (durationSec > 1) {
        add('mp4-duration', 'PASS', `${durationSec.toFixed(2)}s`)
      } else {
        add('mp4-duration', 'FAIL', `Invalid duration (${durationSec}s)`)
      }

      const vM = info.match(/Video:\s*([^,\r\n]+).*?(\d{3,4})x(\d{3,4})/s)
      if (vM) {
        const codec = vM[1].trim()
        const w = Number(vM[2]), h = Number(vM[3])
        const [ew, eh] = expectedDimensions(project?.spec?.format, project?.spec?.quality)
        const dimOk = w === ew && h === eh
        add('mp4-video-stream', dimOk ? 'PASS' : 'FAIL', `${codec}, ${w}x${h} (expected ${ew}x${eh})`)
      } else {
        add('mp4-video-stream', 'FAIL', `No video stream detected in ${videoName}`)
      }

      const hasAudioStream = /Audio:\s*[^\r\n]+/.test(info)
      const requestedVo = project?.spec?.voiceover ? project.spec.voiceover !== 'off' : (project?.voiceover && !String(project.voiceover).startsWith('silent'))
      const requestedMusic = project?.spec?.music && project.spec.music !== 'off'
      if (project?.voiceoverError) {
        add('mp4-audio-stream', 'FAIL', `Voiceover failed: ${project.voiceoverError.slice(0, 140)}`)
      } else if (requestedVo || requestedMusic) {
        if (!hasAudioStream) {
          add('mp4-audio-stream', 'FAIL', `${requestedVo ? 'Voiceover' : 'Music'} was requested but ${videoName} has no audio stream`)
        } else {
          const vol = await detectVolume(bin, videoPath)
          if (vol.maxDb !== null && vol.maxDb > -50) {
            add('mp4-audio-stream', 'PASS', `Audio present (mean ${vol.meanDb} dB, max ${vol.maxDb} dB)`)
            const loud = await measureLoudness(bin, videoPath)
            if (loud && Number.isFinite(loud.inputI)) {
              const lufsOk = loud.inputI >= -19 && loud.inputI <= -9
              const truePeakOk = !Number.isFinite(loud.inputTp) || loud.inputTp <= 0.5
              add('mp4-audio-loudness', lufsOk && truePeakOk ? 'PASS' : 'WARN',
                `Integrated ${loud.inputI.toFixed(1)} LUFS, true peak ${Number.isFinite(loud.inputTp) ? loud.inputTp.toFixed(1) : 'n/a'} dBTP (target -14 LUFS / -1 dBTP)`)
            } else {
              add('mp4-audio-loudness', 'WARN', 'Loudness measurement unavailable')
            }
          } else {
            add('mp4-audio-stream', 'FAIL', `Audio stream is silent or too quiet (max ${vol.maxDb} dB)`)
          }
        }
      } else {
        add('mp4-audio-stream', 'PASS', hasAudioStream ? 'Audio stream present' : 'Silent mode as configured')
      }

      // Extract start, mid, end frames for visual inspection and verify non-blank content
      if (durationSec > 0.5) {
        const evalDir = join(outDir, 'eval')
        await mkdir(evalDir, { recursive: true })
        const points = [
          { name: 'frame-start.png', ts: Math.min(0.8, durationSec * 0.1) },
          { name: 'frame-mid.png', ts: durationSec * 0.5 },
          { name: 'frame-end.png', ts: Math.max(0.2, durationSec * 0.85) },
        ]
        const sizes = []
        let validCount = 0
        for (const p of points) {
          const outPng = join(evalDir, p.name)
          await runFfmpeg(['-y', '-ss', p.ts.toFixed(2), '-i', videoPath, '-vframes', '1', outPng], 30000).catch(() => {})
          if (existsSync(outPng)) {
            frames.push(outPng)
            const fst = await stat(outPng).catch(() => ({ size: 0 }))
            sizes.push(fst.size)
            if (fst.size > 1500) validCount++
          }
        }
        add('eval-frames', frames.length === 3 && validCount === 3 ? 'PASS' : 'FAIL', `Extracted ${frames.length}/3 inspection frames in eval/ (${sizes.map((s) => Math.round(s / 1024) + 'KB').join(', ')})`)
      }

      const freezes = await detectStaticHolds(bin, videoPath, 3.0)
      add('video-static-hold', freezes.length === 0 ? 'PASS' : 'FAIL',
        freezes.length ? `Detected ${freezes.length} static hold(s) > 3s (max ${Math.max(...freezes).toFixed(1)}s)` : 'No static holds > 3s')

      if (hasAudioStream && (requestedVo || requestedMusic)) {
        const silences = await detectSilenceGaps(bin, videoPath, 0.7)
        add('audio-silence-gaps', silences.length === 0 ? 'PASS' : 'FAIL',
          silences.length ? `Detected ${silences.length} silence gap(s) > 0.7s (max ${Math.max(...silences).toFixed(1)}s)` : 'No silence gaps > 0.7s')
      }
    }
  }

  // Storyboard & Phase 5 quality gates
  let storyboard = null
  const sbPath = join(outDir, 'storyboard.json')
  if (existsSync(sbPath)) {
    try { storyboard = JSON.parse(await readFile(sbPath, 'utf8')) } catch { /* handled below */ }
  }
  const gateScenes = storyboard?.scenes?.length ? storyboard.scenes : (project?.scenes || [])
  if (gateScenes.length) {
    const sbBlob = JSON.stringify(gateScenes)
    const phMatch = sbBlob.match(PLACEHOLDER_RE)
    add('storyboard-placeholder-text', phMatch ? 'FAIL' : 'PASS', phMatch ? `Placeholder text found: "${phMatch[0]}"` : 'No placeholder text')

    if (storyboard?.scenes?.length) {
      const missingEv = storyboard.scenes.filter((s) => {
        const ev = s.evidence
        if (ev && typeof ev === 'object') return !(EVIDENCE_KINDS.includes(ev.kind) && typeof ev.source === 'string' && ev.source.trim())
        return !(typeof ev === 'string' && ev.trim())
      })
      add('storyboard-evidence', missingEv.length === 0 ? 'PASS' : 'FAIL',
        missingEv.length ? `${missingEv.length} scene(s) missing evidence` : 'All scenes cite evidence')

      const repeats = []
      for (let i = 1; i < storyboard.scenes.length; i++) {
        if (storyboard.scenes[i].shot && storyboard.scenes[i].shot === storyboard.scenes[i - 1].shot) {
          repeats.push(`Scene ${i + 1} (${storyboard.scenes[i].shot})`)
        }
      }
      add('storyboard-repeated-shots', repeats.length === 0 ? 'PASS' : 'FAIL',
        repeats.length ? `Repeated consecutive shots: ${repeats.join(', ')}` : 'No repeated consecutive shots')
    }

    const overlongOnScreen = gateScenes.filter((s) => {
      if (s.shot === 'terminal' || s.visualType === 'terminal') return false
      const txt = String(s.onScreenText || s.headline || '').trim()
      return txt.split(/\s+/).filter(Boolean).length > 16
    })
    add('text-clipping-check', overlongOnScreen.length === 0 ? 'PASS' : 'FAIL',
      overlongOnScreen.length ? `${overlongOnScreen.length} scene(s) exceed safe on-screen word limit` : 'On-screen text within safe bounds')

    const modeLower = String(project?.spec?.mode || storyboard?.mode || '').toLowerCase()
    const hasApp = Boolean(project?.spec?.url || project?.spec?.pageUrl || project?.spec?.isDemo)
    if (hasApp && ['launch', 'feature', 'hackathon', 'walkthrough', 'webpage'].includes(modeLower)) {
      const productShots = new Set(['full-bleed-ui', 'zoom-to-element', 'cursor-follow', 'split', 'device-frame', 'terminal', 'page-hero', 'page-scroll', 'page-zoom', 'page-pan'])
      const productDur = gateScenes.filter((s) => productShots.has(s.shot)).reduce((n, s) => n + (Number(s.duration) || 3), 0)
      const totalDur = gateScenes.reduce((n, s) => n + (Number(s.duration) || 3), 0) || 1
      const ratio = productDur / totalDur
      add('product-footage-ratio', ratio >= 0.5 ? 'PASS' : 'FAIL',
        `${Math.round(ratio * 100)}% product-focused scenes (minimum 50% required)`)
    }

    const transStyles = new Set(
      gateScenes.map((s) => String(s.transition || '').trim()).filter((t) => t && t !== 'none')
    )
    add('visual-transition-cap', transStyles.size <= 2 ? 'PASS' : 'FAIL',
      `${transStyles.size} transition style(s) used (max 2 allowed${transStyles.size ? `: ${[...transStyles].join(', ')}` : ''})`)

    if (durationSec > 0 && modeLower) {
      const tdef = getVideoType(modeLower)
      if (tdef && tdef.minSec && tdef.maxSec) {
        const inRange = durationSec >= tdef.minSec && durationSec <= tdef.maxSec
        add('mode-duration-range', inRange ? 'PASS' : 'WARN',
          `${durationSec.toFixed(1)}s for ${modeLower} mode (target ${tdef.minSec}-${tdef.maxSec}s)`)
      }
    }
  }

  // Script & anti-slop copy audit
  if (project?.scenes?.length) {
    const allText = project.scenes.map((s) => s.text || '').join(' ')
    const hits = AI_BUZZWORDS.filter((bw) => new RegExp(`\\b${bw}\\b`, 'i').test(allText))
    add('copy-antislop-buzzwords', hits.length === 0 ? 'PASS' : 'WARN', hits.length ? `Found AI buzzwords: ${hits.join(', ')}` : 'No AI buzzwords found')

    const emDashes = (allText.match(/—/g) || []).length
    add('copy-em-dashes', emDashes <= 1 ? 'PASS' : 'WARN', `${emDashes} em-dash(es) in script`)

    const longScenes = project.scenes.filter((s) => String(s.text || '').trim().split(/\s+/).length > 26).length
    add('copy-pacing', longScenes === 0 ? 'PASS' : 'WARN', longScenes ? `${longScenes} scene(s) exceed 26 words` : 'All scenes concise (<= 26 words)')

    const slowScenes = auditPace(project.scenes)
    add('pace-audit', slowScenes.length === 0 ? 'PASS' : 'WARN', slowScenes.length ? `Slow passages (>12s): ${slowScenes.join(', ')}` : 'All scenes crisp (<= 12s)')

    const contIssues = auditContinuity(project.scenes)
    add('continuity-check', contIssues.length === 0 ? 'PASS' : 'WARN', contIssues.length ? contIssues.join('; ') : 'Smooth boundary continuity across all scenes')
  }

  // Visual config anti-slop audit
  if (project?.spec) {
    const tells = []
    if (project.spec.background === 'grid') tells.push('background:grid')
    if (project.spec.badge === true) tells.push('badge:true')
    if (project.spec.emojis === true) tells.push('emojis:true')
    if (project.spec.frame === 'browser') tells.push('frame:browser')
    add('visual-antislop-config', tells.length === 0 ? 'PASS' : 'WARN', tells.length ? `Opted into AI-like tells: ${tells.join(', ')}` : 'Clean non-slop visual config')
  }

  const fails = checks.filter((c) => c.status === 'FAIL').length
  const warns = checks.filter((c) => c.status === 'WARN').length
  const passed = fails === 0
  const result = {
    passed,
    fails,
    warns,
    durationSec,
    frames,
    checks,
    evaluatedAt: new Date().toISOString(),
  }

  if (existsSync(outDir)) {
    await writeFile(join(outDir, 'eval.json'), JSON.stringify(result, null, 2))
  }
  return result
}
