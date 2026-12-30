// Vidsmith strict video editor critique — samples 1 frame/sec, audits hook,
// readability, product proof, variety, and pacing, returns timestamped problems
// with fixes, applies them to storyboard.json, and triggers a single re-render.
import { existsSync } from 'node:fs'
import { mkdir, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { estimateSeconds, SHOT_TYPES } from './brain.js'
import { getFfmpegBin, runFfmpeg } from './edit.js'
import { evaluateOutput } from './eval.js'
import { enforceTransitionCap } from './motion.js'
import { getVideoType } from './types/index.js'

const PAGE_SHOTS = ['page-hero', 'page-scroll', 'page-zoom', 'page-pan']
const PRODUCT_SHOTS = new Set(['full-bleed-ui', 'zoom-to-element', 'cursor-follow', 'split', 'device-frame', 'terminal', ...PAGE_SHOTS])

function fmtTs(sec) {
  const s = Math.max(0, Math.round(sec))
  const m = Math.floor(s / 60)
  const r = s % 60
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`
}

export async function sampleFramesPerSecond(videoPath, framesDir) {
  const bin = await getFfmpegBin()
  if (!bin || !existsSync(videoPath)) return []
  await rm(framesDir, { recursive: true, force: true }).catch(() => {})
  await mkdir(framesDir, { recursive: true })
  const outPattern = join(framesDir, 'sec-%04d.png')
  await runFfmpeg(['-y', '-i', videoPath, '-vf', 'fps=1', outPattern], 60000).catch(() => {})
  const files = (await readdir(framesDir).catch(() => []))
    .filter((f) => /^sec-\d+\.png$/i.test(f))
    .sort()
  const samples = []
  for (let i = 0; i < files.length; i++) {
    const p = join(framesDir, files[i])
    const st = await stat(p).catch(() => ({ size: 0 }))
    samples.push({ second: i, path: p, size: st.size })
  }
  return samples
}

export function reviewAsStrictEditor({ storyboard, project, samples = [], techEval = null }) {
  const scenes = Array.isArray(storyboard?.scenes) && storyboard.scenes.length
    ? storyboard.scenes
    : (Array.isArray(project?.scenes) ? project.scenes : [])
  const timings = Array.isArray(project?.timings) ? project.timings : []
  const mode = String(storyboard?.mode || project?.spec?.mode || 'launch').toLowerCase()
  const typeDef = getVideoType(mode)
  const problems = []

  const sceneStartAt = (idx) => {
    if (timings[idx] && Number.isFinite(Number(timings[idx].start))) return Number(timings[idx].start)
    let acc = 0
    for (let i = 0; i < idx; i++) {
      acc += Number(scenes[i]?.duration) || estimateSeconds(scenes[i]?.text || '', 1)
    }
    return acc
  }

  // 1. Sampled frame sanity check (blank/corrupt or frozen runs at exact 1s timestamps)
  let runStart = 0
  let runLen = 1
  for (let sIdx = 0; sIdx < samples.length; sIdx++) {
    const smp = samples[sIdx]
    if (smp.size < 1800) {
      problems.push({
        timestampSec: smp.second,
        timestamp: fmtTs(smp.second),
        dimension: 'readability',
        severity: 'high',
        sceneIndex: 0,
        problem: `Frame at ${fmtTs(smp.second)} is near-blank (${smp.size} bytes).`,
        fix: { field: 'shot', value: 'full-bleed-ui', reason: 'Replace blank frame with visible UI shot' },
      })
    }
    if (sIdx > 0) {
      const prev = samples[sIdx - 1]
      if (Math.abs(smp.size - prev.size) <= 120) {
        runLen++
      } else {
        if (runLen >= 4) {
          const targetIdx = Math.min(Math.max(0, scenes.length - 1), Math.floor((runStart / Math.max(1, samples.length)) * scenes.length))
          problems.push({
            timestampSec: runStart,
            timestamp: fmtTs(runStart),
            dimension: 'pacing',
            severity: 'high',
            sceneIndex: targetIdx,
            problem: `1fps frame sampling detected a ${runLen}s near-static visual hold starting at ${fmtTs(runStart)}.`,
            fix: { field: 'shot', value: 'zoom-to-element', reason: 'Add zoom-to-element motion to break static hold' },
          })
        }
        runStart = smp.second
        runLen = 1
      }
    }
  }

  // 2. Hook (first 3 seconds)
  if (scenes.length) {
    const s0 = scenes[0]
    const s0Words = String(s0.narration || s0.text || '').trim().split(/\s+/).filter(Boolean).length
    const s0Dur = Number(s0.duration) || estimateSeconds(s0.text || '', 1)
    if (s0Dur > 5.0 || s0Words > 18) {
      const trimmedNar = String(s0.narration || s0.text || '').trim().split(/\s+/).slice(0, 14).join(' ')
      problems.push({
        timestampSec: 0,
        timestamp: '00:00',
        dimension: 'hook',
        severity: 'high',
        sceneIndex: 0,
        problem: `Opening hook runs ${s0Dur.toFixed(1)}s (${s0Words} words) — too slow for the first 3 seconds.`,
        fix: { field: 'narration', value: trimmedNar, duration: 3.8, reason: 'Tighten opening hook to land inside 3–4 seconds' },
      })
    }
    if ((project?.spec?.url || project?.spec?.isDemo) && !PRODUCT_SHOTS.has(s0.shot)) {
      const pageProject = Boolean(project?.spec?.page || project?.spec?.pageUrl || project?.spec?.html)
      problems.push({
        timestampSec: 0,
        timestamp: '00:00',
        dimension: 'hook',
        severity: 'high',
        sceneIndex: 0,
        problem: `Opening 3 seconds use "${s0.shot || 'title-card'}" instead of showing the product immediately.`,
        fix: { field: 'shot', value: pageProject ? 'page-hero' : 'full-bleed-ui', reason: pageProject ? 'Open directly on the live webpage hero' : 'Open directly on live product UI' },
      })
    }
  }

  // 3. Readability, Variety, Pacing, Product Proof per scene
  const transitionsUsed = new Set()
  let prodDur = 0
  let totalDur = 0

  scenes.forEach((sc, i) => {
    const ts = sceneStartAt(i)
    const dur = Number(timings[i]?.duration) || Number(sc.duration) || estimateSeconds(sc.text || '', 1)
    totalDur += dur
    if (PRODUCT_SHOTS.has(sc.shot)) prodDur += dur
    if (sc.transition && sc.transition !== 'none') transitionsUsed.add(sc.transition)

    const onWords = String(sc.onScreenText || sc.headline || '').trim().split(/\s+/).filter(Boolean)
    if (sc.shot !== 'terminal' && sc.visualType !== 'terminal' && onWords.length > 9) {
      problems.push({
        timestampSec: Math.round(ts),
        timestamp: fmtTs(ts),
        dimension: 'readability',
        severity: 'medium',
        sceneIndex: i,
        problem: `Scene ${i + 1} on-screen text has ${onWords.length} words ("${onWords.slice(0, 6).join(' ')}…") — hard to scan in motion.`,
        fix: { field: 'onScreenText', value: onWords.slice(0, 7).join(' '), reason: 'Trim on-screen copy to <= 7 words' },
      })
    }

    const emDashes = ((String(sc.narration || sc.text || '').match(/—/g) || []).length) +
      ((String(sc.onScreenText || sc.headline || '').match(/—/g) || []).length)
    if (emDashes > 0) {
      problems.push({
        timestampSec: Math.round(ts),
        timestamp: fmtTs(ts),
        dimension: 'readability',
        severity: 'medium',
        sceneIndex: i,
        problem: `Scene ${i + 1} uses ${emDashes} em dash(es) in spoken or on-screen copy.`,
        fix: { field: 'emDash', value: 0, reason: 'Replace em dashes with commas or middle dots' },
      })
    }

    const narWords = String(sc.narration || sc.text || '').trim().split(/\s+/).filter(Boolean)
    if (dur > 12 || narWords.length > 26) {
      problems.push({
        timestampSec: Math.round(ts),
        timestamp: fmtTs(ts),
        dimension: 'pacing',
        severity: 'high',
        sceneIndex: i,
        problem: `Scene ${i + 1} drags (${dur.toFixed(1)}s, ${narWords.length} words).`,
        fix: { field: 'narration', value: narWords.slice(0, 22).join(' '), duration: Math.min(10, dur), reason: 'Tighten scene narration to <= 22 words' },
      })
    } else if (dur < 1.3) {
      problems.push({
        timestampSec: Math.round(ts),
        timestamp: fmtTs(ts),
        dimension: 'pacing',
        severity: 'medium',
        sceneIndex: i,
        problem: `Scene ${i + 1} is a flash cut (${dur.toFixed(1)}s).`,
        fix: { field: 'duration', value: 2.5, reason: 'Extend flash cut to at least 2.5s' },
      })
    }

    if (i > 0 && sc.shot && sc.shot === scenes[i - 1].shot) {
      const isPage = Boolean(sc.customImage) || PAGE_SHOTS.includes(sc.shot)
      const alt = isPage
        ? (PAGE_SHOTS.find((st) => st !== sc.shot) || 'page-zoom')
        : (SHOT_TYPES.find((st) => st !== sc.shot && PRODUCT_SHOTS.has(st)) || 'split')
      problems.push({
        timestampSec: Math.round(ts),
        timestamp: fmtTs(ts),
        dimension: 'variety',
        severity: 'high',
        sceneIndex: i,
        problem: `Scene ${i + 1} repeats shot "${sc.shot}" back-to-back with Scene ${i}.`,
        fix: { field: 'shot', value: alt, reason: `Swap repeated shot "${sc.shot}" to "${alt}"` },
      })
    }
  })

  if (transitionsUsed.size > 2) {
    problems.push({
      timestampSec: 0,
      timestamp: '00:00',
      dimension: 'variety',
      severity: 'high',
      sceneIndex: 0,
      problem: `Uses ${transitionsUsed.size} transition styles (${[...transitionsUsed].join(', ')}); max 2 allowed.`,
      fix: { field: 'transitionsCap', value: 2, reason: 'Cap transition styles at <= 2 per video' },
    })
  }

  if ((project?.spec?.url || project?.spec?.isDemo) && totalDur > 0 && prodDur / totalDur < 0.5) {
    problems.push({
      timestampSec: Math.round(totalDur * 0.4),
      timestamp: fmtTs(totalDur * 0.4),
      dimension: 'product-proof',
      severity: 'high',
      sceneIndex: Math.min(scenes.length - 1, 1),
      problem: `Product footage ratio is only ${Math.round((prodDur / totalDur) * 100)}% (minimum 50% required).`,
      fix: { field: 'shot', value: 'split', reason: 'Convert non-product scene to split UI proof' },
    })
  }

  const staticCheck = techEval?.checks?.find((c) => c.name === 'video-static-hold' && c.status === 'FAIL')
  if (staticCheck) {
    problems.push({
      timestampSec: Math.round(totalDur * 0.5),
      timestamp: fmtTs(totalDur * 0.5),
      dimension: 'pacing',
      severity: 'high',
      sceneIndex: Math.floor(scenes.length / 2),
      problem: `Static frame hold detected (${staticCheck.detail}).`,
      fix: { field: 'shot', value: 'zoom-to-element', reason: 'Add zoom-to-element motion to break static hold' },
    })
  }

  if (typeDef && totalDur > 0 && (totalDur < typeDef.minSec || totalDur > typeDef.maxSec)) {
    problems.push({
      timestampSec: Math.round(totalDur),
      timestamp: fmtTs(totalDur),
      dimension: 'pacing',
      severity: 'medium',
      sceneIndex: Math.max(0, scenes.length - 1),
      problem: `Total duration ${totalDur.toFixed(1)}s is outside ${mode} target (${typeDef.minSec}-${typeDef.maxSec}s).`,
      fix: null,
    })
  }

  const highCount = problems.filter((p) => p.severity === 'high').length
  const medCount = problems.filter((p) => p.severity === 'medium').length
  const technicalPassed = Boolean(techEval?.passed)
  // Never mark passing solely because technical checks pass
  const passed = technicalPassed && highCount === 0 && medCount <= 1

  const dimensions = {
    hook: problems.some((p) => p.dimension === 'hook') ? 'NEEDS_FIX' : 'PASS',
    readability: problems.some((p) => p.dimension === 'readability') ? 'NEEDS_FIX' : 'PASS',
    productProof: problems.some((p) => p.dimension === 'product-proof') ? 'NEEDS_FIX' : 'PASS',
    variety: problems.some((p) => p.dimension === 'variety') ? 'NEEDS_FIX' : 'PASS',
    pacing: problems.some((p) => p.dimension === 'pacing') ? 'NEEDS_FIX' : 'PASS',
  }

  return { passed, technicalPassed, highCount, medCount, dimensions, problems }
}

export function cleanEmDashes(text, replacement = ', ') {
  return String(text || '')
    .replace(/\s*—\s*/g, replacement)
    .replace(/(,\s*){2,}/g, ', ')
    .replace(/,\s*([.!?])/g, '$1')
    .trim()
}

export function applyCritiqueFixes(storyboard, problems = []) {
  if (!storyboard || !Array.isArray(storyboard.scenes)) return { storyboard, applied: [] }
  const next = JSON.parse(JSON.stringify(storyboard))
  const applied = []

  for (const p of problems) {
    if (!p.fix) continue
    if (p.fix.field === 'transitionsCap') {
      next.scenes = enforceTransitionCap(next.scenes, Number(p.fix.value) || 2)
      applied.push(`Capped transitions to <= 2 styles`)
      continue
    }
    const sc = next.scenes[p.sceneIndex]
    if (!sc) continue
    if (p.fix.field === 'narration') {
      sc.narration = p.fix.value
      sc.text = p.fix.value
      if (p.fix.duration) sc.duration = p.fix.duration
      applied.push(`Scene ${p.sceneIndex + 1}: ${p.fix.reason}`)
    } else if (p.fix.field === 'onScreenText') {
      sc.onScreenText = p.fix.value
      sc.headline = p.fix.value
      applied.push(`Scene ${p.sceneIndex + 1}: ${p.fix.reason}`)
    } else if (p.fix.field === 'shot') {
      sc.shot = p.fix.value
      applied.push(`Scene ${p.sceneIndex + 1}: ${p.fix.reason}`)
    } else if (p.fix.field === 'duration') {
      sc.duration = p.fix.value
      applied.push(`Scene ${p.sceneIndex + 1}: ${p.fix.reason}`)
    } else if (p.fix.field === 'emDash') {
      const narration = cleanEmDashes(sc.narration || sc.text || '', ', ')
      const onScreen = cleanEmDashes(sc.onScreenText || sc.headline || '', ' · ')
      sc.narration = narration
      sc.text = narration
      if (sc.onScreenText || sc.headline) {
        sc.onScreenText = onScreen
        sc.headline = onScreen
      }
      applied.push(`Scene ${p.sceneIndex + 1}: ${p.fix.reason}`)
    }
  }

  return { storyboard: next, applied }
}

export function scoreReview(review, evalRes) {
  const fails = Number(evalRes?.fails) || 0
  const warns = Number(evalRes?.warns) || 0
  const high = Number(review?.highCount) || 0
  const med = Number(review?.medCount) || 0
  return Number((100 - fails * 25 - warns * 4 - high * 12 - med * 4).toFixed(1))
}

function reviewSummary(review, evalRes) {
  return {
    passed: Boolean(review?.passed),
    high: Number(review?.highCount) || 0,
    med: Number(review?.medCount) || 0,
    fails: Number(evalRes?.fails) || 0,
    warns: Number(evalRes?.warns) || 0,
    score: scoreReview(review, evalRes),
  }
}

export async function critiqueOutput(outDir, { rerender = true, rerenderFn = null, maxRounds = 1 } = {}) {
  const projectPath = join(outDir, 'project.json')
  const sbPath = join(outDir, 'storyboard.json')
  const project = existsSync(projectPath) ? JSON.parse(await readFile(projectPath, 'utf8')) : null
  let currentStoryboard = existsSync(sbPath) ? JSON.parse(await readFile(sbPath, 'utf8')) : null
  const videoPath = existsSync(join(outDir, 'video.mp4')) ? join(outDir, 'video.mp4') : join(outDir, 'video.webm')
  const limit = Math.max(1, Math.min(5, Number(maxRounds) || 1))
  const history = []
  const appliedAll = []
  let rerendered = false
  let lastEval = null
  let lastReview = null
  let lastSamples = []

  const inspect = async (round) => {
    const evalRes = await evaluateOutput(outDir)
    const framesDir = join(outDir, round === 0 ? 'critique-frames' : `critique-frames-r${round}`)
    const samples = await sampleFramesPerSecond(videoPath, framesDir)
    const review = reviewAsStrictEditor({ storyboard: currentStoryboard, project, samples, techEval: evalRes })
    return { evalRes, samples, review }
  }

  for (let round = 0; round < limit; round++) {
    const inspected = await inspect(round)
    lastEval = inspected.evalRes
    lastSamples = inspected.samples
    lastReview = inspected.review
    const entry = { round, ...reviewSummary(lastReview, lastEval), fixesApplied: [] }
    history.push(entry)

    if (!currentStoryboard || !Array.isArray(currentStoryboard.scenes)) break
    if (!lastReview.problems.some((p) => p.fix)) break
    const fixed = applyCritiqueFixes(currentStoryboard, lastReview.problems)
    if (!fixed.applied.length) break
    entry.fixesApplied = fixed.applied
    appliedAll.push(...fixed.applied)
    currentStoryboard = fixed.storyboard
    await writeFile(sbPath, JSON.stringify(currentStoryboard, null, 2))
    if (rerender && typeof rerenderFn === 'function') {
      await rerenderFn(currentStoryboard, sbPath)
      rerendered = true
    } else {
      break
    }
  }

  // A rerender may have happened on the last allowed round; inspect it so the
  // report always describes the video that actually sits in outDir.
  if (rerendered && history.length && history[history.length - 1].fixesApplied?.length) {
    const inspected = await inspect(history.length)
    lastEval = inspected.evalRes
    lastSamples = inspected.samples
    lastReview = inspected.review
    history.push({ round: history.length, ...reviewSummary(lastReview, lastEval), fixesApplied: [], final: true })
  }

  const report = {
    ...lastReview,
    framesSampled: lastSamples.length,
    fixesApplied: appliedAll,
    rerendered,
    finalTechnicalPassed: Boolean(lastEval?.passed),
    rounds: history,
    iterations: history.length,
    critiquedAt: new Date().toISOString(),
  }
  await writeFile(join(outDir, 'critique.json'), JSON.stringify(report, null, 2))
  return report
}
