#!/usr/bin/env node
// Vidsmith CLI engine.
// node cli.js create                         → interactive: asks clarifications, then renders
// node cli.js create --idea "..." --format portrait --voice zara --yes
// node cli.js run spec.json [--out DIR]
// node cli.js critique|refine|eval|review <output-dir>
// node cli.js learn [--json] [--reset] [--path FILE]
// node cli.js voices
import { createInterface } from 'node:readline/promises'
import { execFile } from 'node:child_process'
import { stdin as input, stdout as output } from 'node:process'
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  THEMES, VOICES, buildChapters, buildHooks, buildSrt, createStoryboard, enrichScenesWithVisuals, estimateSeconds, fixScript, generateCreativeBrief, generateDirections, generatePlan,
  generateStoryboardOptions, normalizeAccent, normalizeFormat, normalizeGender, resolveQuality, resolveVoice, scoreScript, slugify, snapDurationToBeat, socialCaption,
  validateStoryboard,
} from './brain.js'
import { captureApp, captureTerminalCommands } from './capture.js'
import { critiqueOutput } from './critique.js'
import { DIRECTIONS, resolveDirection } from './direction.js'
import { resolveVariant, selectDesignVariant } from './genes.js'
import { defaultLedgerPath, emptyLedger, loadLedger, recordOutcomeToFile, saveLedger, summarizeLedger } from './learn.js'
import { getVideoType, validateTypeInputs } from './types/index.js'
import { buildPageStoryboard, prepareWebpage } from './page.js'
import { MUSIC_STYLES, editVideo, hasFfmpeg } from './edit.js'
import { evaluateOutput, visionReviewFrames } from './eval.js'
import { MOTION_PRESET_NAMES } from './motion.js'
import { ATMOSPHERE_LEVELS, FPS_OPTIONS, TRANSITION_STYLES, normalizeFps, normalizeHexColor, renderVideo, renderVideoDeterministic, videoSize } from './render.js'
import { startReviewServer } from './review.js'
import { generateClips } from './voice.js'

let rl = null
const getRl = () => (rl ||= createInterface({ input, output }))
const closeRl = () => { if (rl) { rl.close(); rl = null } }
const ask = async (q, def) => {
  const a = (await getRl().question(def ? `${q} [${def}]: ` : `${q}: `)).trim()
  return a || def || ''
}
const pick = async (q, options, defIndex = 0) => {
  console.log(`\n${q}`)
  options.forEach((o, i) => console.log(`  ${i + 1}. ${o}`))
  const a = await ask('Your choice (number or name)', options[defIndex])
  const n = parseInt(a, 10)
  if (!Number.isNaN(n) && n >= 1 && n <= options.length) return options[n - 1]
  const hit = options.find((o) => o.toLowerCase().startsWith(a.toLowerCase()))
  return hit || options[defIndex]
}

const BOOL_FLAGS = new Set(['yes', 'badge', 'emojis', 'photos', 'no-mp4', 'mp4', 'all-formats', 'snap-beat', 'deterministic', 'install', 'storyboard-only', 'no-refine', 'no-learn', 'learn', 'no-record', 'json', 'reset', 'no-rerender', 'no-sfx', 'particles', 'no-particles'])

export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}
const flagTrue = (flags, key) => flags[key] === 'true' || flags[key] === true
const flagFalse = (flags, key) => flags[key] === 'false' || flags[key] === false
const isBoolTrue = (v, fallback = false) => (v === undefined ? fallback : v === true || v === 'true')

export function applyRenderFlags(spec, flags) {
  if (flags.quality !== undefined) spec.quality = flags.quality
  if (flags.fps !== undefined) spec.fps = normalizeFps(flags.fps, spec.fps)
  if (flags.motion !== undefined) spec.motion = flags.motion
  if (flags.transition !== undefined) spec.transition = flags.transition
  if (flags.color !== undefined) spec.accentColor = flags.color
  else if (flags.brandColor !== undefined) spec.accentColor = flags.brandColor
  else if (flags.accentColor !== undefined) spec.accentColor = flags.accentColor
  if (flags.grain !== undefined) spec.grain = flags.grain
  if (flags.vignette !== undefined) spec.vignette = flags.vignette
  if (flags.particles !== undefined) spec.particles = flagTrue(flags, 'particles')
  if (flags['no-particles'] !== undefined) spec.particles = !flagTrue(flags, 'no-particles')
  if (flags.watermark !== undefined) spec.watermark = flags.watermark
  if (flags.musicVolume !== undefined) spec.musicVolume = Number(flags.musicVolume)
  if (flags.sfxVolume !== undefined) spec.sfxVolume = Number(flags.sfxVolume)
  if (flags['no-sfx'] !== undefined) spec.sfx = !flagTrue(flags, 'no-sfx')
  if (flags.bpm !== undefined) spec.bpm = Number(flags.bpm) || spec.bpm
  if (flags.vibe !== undefined) spec.vibe = flags.vibe
  else if (flags.direction !== undefined) spec.vibe = flags.direction
  if (flags.seed !== undefined) spec.seed = flags.seed
  if (flags.theme !== undefined) spec.theme = flags.theme
  if (flags.frame !== undefined) spec.frame = flags.frame
  if (flags.background !== undefined) spec.background = flags.background
  else if (flags.bg !== undefined) spec.background = flags.bg
  if (flags.layout !== undefined) spec.layout = flags.layout
  if (flags.captionStyle !== undefined) spec.captionStyle = flags.captionStyle
  else if (flags.captions !== undefined) spec.captionStyle = flags.captions
  const snap = flags['snap-beat'] !== undefined ? flagTrue(flags, 'snap-beat') : (flags.snapToBeat !== undefined ? isBoolTrue(flags.snapToBeat) : undefined)
  if (snap !== undefined) spec.snapToBeat = snap
  if (flags.logo !== undefined) spec.logo = flags.logo
  if (flags.musicTrack !== undefined) spec.musicTrack = flags.musicTrack
  if (flags.music !== undefined) spec.music = flags.music
  if (flags.voiceover !== undefined) spec.voiceover = flags.voiceover
  if (flags['elevenlabs-key'] !== undefined || flags.elevenLabsKey !== undefined) spec.elevenLabsKey = flags['elevenlabs-key'] || flags.elevenLabsKey
  if (flags.deterministic !== undefined) spec.deterministic = flagTrue(flags, 'deterministic')
  if (flags['no-mp4'] !== undefined ? flagTrue(flags, 'no-mp4') : flagFalse(flags, 'mp4')) spec.mp4 = false
  else if (flags.mp4 !== undefined) spec.mp4 = flagTrue(flags, 'mp4')
  if (flags.displayUrl !== undefined) spec.displayUrl = flags.displayUrl
  if (flags.url !== undefined) spec.url = flags.url
  if (flags.html !== undefined) spec.html = flags.html
  if (flags.page !== undefined) {
    if (/^https?:\/\//i.test(flags.page)) spec.pageUrl = flags.page
    else spec.html = flags.page
  }
  if (flags.cmd !== undefined) spec.cmd = flags.cmd
  if (flags.cwd !== undefined) spec.cwd = flags.cwd
  if (flags.storyboard !== undefined) spec.storyboardPath = flags.storyboard
  if (flags['storyboard-only'] !== undefined) spec.storyboardOnly = flagTrue(flags, 'storyboard-only')
  if (flags.refine !== undefined) {
    const raw = String(flags.refine)
    const parsed = raw === 'true' ? 1 : Number(raw)
    spec.refine = raw === 'false' ? 0 : Math.max(0, Math.min(5, Number.isFinite(parsed) ? parsed : 1))
  }
  if (flags['no-refine'] !== undefined && flagTrue(flags, 'no-refine')) spec.refine = 0
  if (flags['no-learn'] !== undefined && flagTrue(flags, 'no-learn')) spec.learn = false
  if (flags.learn !== undefined) spec.learn = !flagFalse(flags, 'learn')
  if (flags.ledger !== undefined) spec.ledgerPath = flags.ledger
  if (flags.pick !== undefined) spec.pick = Number(flags.pick)
  if (flags.yes !== undefined) spec.yes = flagTrue(flags, 'yes')
  return spec
}

const MIME_TYPES = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
}

export async function loadDataUri(filePath) {
  if (!filePath) return null
  try {
    const buf = await readFile(resolve(filePath))
    const ext = String(filePath).toLowerCase().slice(String(filePath).lastIndexOf('.'))
    const mime = MIME_TYPES[ext] || 'application/octet-stream'
    const b64 = buf.toString('base64')
    return { b64, mime, dataUrl: `data:${mime};base64,${b64}` }
  } catch {
    return null
  }
}

export function parseArgs(argv) {
  const flags = {}
  const positionals = []
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a.startsWith('--')) {
      const key = a.slice(2)
      const next = argv[i + 1]
      if (!BOOL_FLAGS.has(key) && next && !next.startsWith('--')) {
        flags[key] = next
        i++
      } else {
        flags[key] = 'true'
      }
    } else {
      positionals.push(a)
    }
  }
  return { flags, positional: positionals[0] }
}

async function interactiveSpec(flags) {
  const nonInteractive = flags.yes === 'true'
  if (!nonInteractive) console.log('\n🎬 Vidsmith CLI — let\'s clarify your video (Enter = default)\n')
  let idea = flags.idea || ''
  while (!idea.trim()) {
    if (nonInteractive) throw new Error('Missing --idea when using --yes')
    idea = await ask('1. What is the video about? (e.g. 5 morning habits that make you productive)')
  }

  const audience = flags.audience || (nonInteractive ? 'general audience' : await ask('2. Who is it for?', 'general audience'))

  const platformRaw = flags.platform || (nonInteractive ? 'YouTube Shorts' : await pick('3. Which platform?', [
    'YouTube Shorts', 'TikTok', 'Instagram Reels', 'LinkedIn', 'X (Twitter)',
  ]))
  const platform = String(platformRaw)

  const mode = flags.mode || (nonInteractive ? 'launch' : await pick('4b. Video type / mode?', ['launch (product overview)', 'feature (single feature spotlight)', 'hackathon (problem -> live demo -> stack)', 'walkthrough (full app tour)', 'tutorial (step-by-step hands-on)', 'webpage (build or capture a landing page, turn the page itself into the video)', 'short (15-30s vertical)'], 0)).split(' ')[0]

  const orientRaw = flags.format || flags.orientation || (nonInteractive ? '9:16' : await pick('4. Video orientation?', [
    'portrait (9:16 — Shorts / Reels / TikTok)',
    'landscape (16:9 — YouTube)',
    'square (1:1 — feed post)',
  ]))
  const format = normalizeFormat(String(orientRaw))

  const lenRaw = flags.length || flags.lengthSec || (nonInteractive ? '45s' : await pick('5. Length?', ['30s', '45s', '60s', '90s'], 1))
  const lengthSec = parseInt(String(lenRaw).replace(/\D/g, ''), 10) || 45

  let accent = normalizeAccent(flags.accent)
  let gender = normalizeGender(flags.gender)
  let voiceId = flags.voice || ''
  const vibeInput = flags.vibe || flags.direction || 'auto'
  const previewDir = resolveDirection(vibeInput, { idea, seed: flags.seed })
  const dirVoice = VOICES.find((v) => v.id === previewDir.voice) || VOICES[0]
  if (!voiceId) {
    if (nonInteractive) {
      if (accent || gender) {
        const match = (!accent || dirVoice.accent === accent) && (!gender || dirVoice.gender === gender)
        voiceId = match ? dirVoice.id : resolveVoice('auto', { accent, gender }).id
      } else {
        voiceId = 'auto'
      }
    } else {
      if (!accent) {
        const accChoice = await pick('6. Voice accent?', ['Auto (from vibe)', 'Indian English (en-IN)', 'US English (en-US)', 'UK English (en-GB)', 'Any'], 0)
        accent = normalizeAccent(accChoice.replace(/^Auto.*/i, '').split(' ')[0])
      }
      if (!gender) {
        const genChoice = await pick('7. Voice gender?', ['Auto (from vibe)', 'Female', 'Male', 'Any'], 0)
        gender = normalizeGender(genChoice.replace(/^Auto.*/i, ''))
      }
      const pool = VOICES.filter((v) => (!accent || v.accent === accent) && (!gender || v.gender === gender))
      const finalPool = pool.length ? pool : VOICES
      console.log('\n8. Pick a voice:')
      finalPool.forEach((v, i) => console.log(`   ${i + 1}. ${v.name} (${v.gender}, ${v.accentLabel}) — ${v.label} · ${v.bestFor}`))
      const defVoice = finalPool.find((v) => v.id === previewDir.voice) || finalPool[0]
      const a = await ask('Voice number or name', defVoice.name)
      const n = parseInt(a, 10)
      voiceId = (!Number.isNaN(n) && finalPool[n - 1]) ? finalPool[n - 1].id : a
    }
  }

  const themePick = flags.theme || (nonInteractive ? undefined : await pick('9. Visual theme?', [`Auto (${previewDir.name}: ${previewDir.theme})`, 'editorial-light', 'clean-dark', 'warm-paper', 'forest-ink', 'slate-blue', 'none'], 0))
  const theme = flags.theme || (themePick && !/^Auto/i.test(themePick) ? themePick : undefined)
  const framePick = flags.frame || (nonInteractive ? undefined : await pick('10. Screen/video frame?', [`Auto (${previewDir.name}: ${previewDir.frame})`, 'clean', 'none', 'minimal', 'browser', 'cinema', 'brutal', 'print', 'terminal'], 0))
  const frame = flags.frame || (framePick && !/^Auto/i.test(framePick) ? framePick : undefined)
  const bgPick = flags.background || flags.bg || (nonInteractive ? undefined : await pick('11. Background style?', [`Auto (${previewDir.name}: ${previewDir.background})`, 'solid', 'subtle-gradient', 'none'], 0))
  const background = flags.background || flags.bg || (bgPick && !/^Auto/i.test(bgPick) ? bgPick : undefined)
  const layoutPick = flags.layout || (nonInteractive ? undefined : await pick('12. Layout style?', [`Auto (${previewDir.name}: ${previewDir.layout})`, 'default', 'split'], 0))
  const layout = flags.layout || (layoutPick && !/^Auto/i.test(layoutPick) ? layoutPick : undefined)
  const tone = flags.tone || (nonInteractive ? 'energetic and friendly' : await pick('13. Tone?', ['energetic and friendly', 'calm expert', 'funny and fast', 'dramatic storyteller', 'motivational coach']))
  const goal = flags.goal || (nonInteractive ? 'Get more followers' : await pick('14. Goal?', ['Get more followers', 'Make people save the video', 'Get shares / sends', 'Drive comments', 'Sell something']))
  const captionStyle = flags.captionStyle || flags.captions || undefined

  const spec = {
    idea, audience, platform, format, lengthSec, mode,
    voice: voiceId, accent, gender,
    vibe: vibeInput, seed: flags.seed,
    theme, frame, background, layout,
    tone, goal, captionStyle,
    music: flags.music || undefined,
    badge: flags.badge === 'true',
    emojis: flags.emojis === 'true',
    photos: flags.photos === 'true',
    voiceover: flags.voiceover || 'auto',
  }
  applyRenderFlags(spec, flags)
  console.log(`\n🎨 Creative direction: ${previewDir.name} — ${previewDir.tagline} (${previewDir.music} @ ${previewDir.bpm} BPM)`)
  console.log('\n— Your spec —')
  console.log(JSON.stringify(spec, null, 2))
  if (!flags.yes) {
    const go = await ask('Proceed? (y/n)', 'y')
    if (!/^y/i.test(go)) { console.log('Cancelled. Nothing rendered.'); process.exit(0) }
  }
  return spec
}

async function buildOutputs(spec, outDir) {
  let pageInfo = spec.page && typeof spec.page === 'object' && Array.isArray(spec.page.sections) && spec.page.sections.length ? spec.page : null
  const hasPageSource = Boolean(
    spec.html || spec.pageUrl ||
    (typeof spec.page === 'string' && spec.page) ||
    (spec.pageContent && typeof spec.pageContent === 'object' && Object.keys(spec.pageContent).length) ||
    (spec.page && typeof spec.page === 'object' && !Array.isArray(spec.page.sections))
  )
  const pageRequested = Boolean(pageInfo || hasPageSource || String(spec.mode || '').toLowerCase() === 'webpage')
  const mode = String(pageRequested ? 'webpage' : (spec.mode || (spec.url ? 'launch' : 'short'))).toLowerCase()
  const typeDef = getVideoType(mode)
  const typeCheck = validateTypeInputs(mode, spec)
  if (!typeCheck.ok) {
    throw new Error(`Missing required material for "${mode}" video:\n  - ${typeCheck.missing.join('\n  - ')}`)
  }
  const directionIdea = String(spec.idea || spec.pageUrl || spec.html || spec.url || (typeof spec.page === 'string' ? spec.page : '') || pageInfo?.brandName || pageInfo?.title || '').trim()
  const learnEnabled = spec.learn !== false && !spec._noLearn
  const ledgerPath = learnEnabled ? (spec.ledgerPath || defaultLedgerPath()) : null
  const ledger = ledgerPath ? await loadLedger(ledgerPath) : null
  const dir = resolveDirection(spec.vibe || spec.direction || 'auto', { idea: directionIdea, seed: spec.seed, mode, ledger })
  const geneSel = resolveVariant(dir, { variant: spec.variant, genes: spec.genes }) || selectDesignVariant(dir, { idea: directionIdea, seed: spec.seed, mode, ledger })
  const genes = geneSel.genes
  const explicitVoice = spec.voice && String(spec.voice).toLowerCase() !== 'auto'
  let voice
  if (explicitVoice) {
    voice = resolveVoice(spec.voice, { accent: spec.accent, gender: spec.gender })
  } else if (spec.accent || spec.gender) {
    const dv = VOICES.find((v) => v.id === dir.voice)
    const match = dv && (!spec.accent || dv.accent === spec.accent) && (!spec.gender || dv.gender === spec.gender)
    voice = match ? dv : resolveVoice('auto', { accent: spec.accent, gender: spec.gender })
  } else {
    voice = resolveVoice(dir.voice)
  }
  if (!pageInfo && (mode === 'webpage' || hasPageSource)) {
    const preferredThemeId = spec.theme && !['auto', 'custom'].includes(spec.theme) ? spec.theme : dir.theme
    const baseTheme = { ...(THEMES.find((t) => t.id === preferredThemeId) || THEMES[0]), ...(spec.customTheme || {}) }
    console.log('\n🌐 Building / capturing the webpage first…')
    pageInfo = await prepareWebpage({ ...spec, cwd: spec.cwd || process.cwd() }, outDir, { direction: dir, theme: baseTheme })
    spec = { ...spec, page: pageInfo, mode: 'webpage' }
  }
  const explicitTheme = Boolean(spec.theme && spec.theme !== 'auto')
  const brand = (!pageInfo && !explicitTheme && (spec.cwd || spec.url))
    ? await extractProductBrand(spec.cwd || process.cwd()).catch(() => null)
    : null
  const pageTheme = pageInfo && pageInfo.theme && typeof pageInfo.theme === 'object' ? pageInfo.theme : null
  const customTheme = spec.customTheme || (pageTheme ? { ...pageTheme, id: 'page' } : null) || (brand?.theme ? brand.theme : null)
  const theme = explicitTheme ? spec.theme : (customTheme ? 'custom' : dir.theme)
  if (brand?.logo && !spec.logo) spec.logo = brand.logo
  if (brand?.fontFamily && !spec.brand?.fontFamily) {
    spec.brand = { ...(spec.brand || {}), ...brand }
  }
  const background = spec.background && spec.background !== 'auto' ? spec.background : (genes.background || dir.background)
  const captionStyle = spec.captionStyle && spec.captionStyle !== 'auto' ? spec.captionStyle : (genes.captionStyle || dir.captionStyle)
  const music = spec.music && spec.music !== 'auto' ? spec.music : dir.music
  const badge = Boolean(spec.badge)
  const emojis = Boolean(spec.emojis)
  const pageIdea = pageInfo ? String(pageInfo.brandName || pageInfo.title || pageInfo.sourceUrl || 'Webpage').trim() : ''
  const effectiveIdea = String(spec.idea || pageIdea || '').trim()
  const brief = {
    idea: effectiveIdea, audience: spec.audience || 'general audience',
    platform: spec.platform || 'YouTube Shorts',
    tone: spec.tone || 'energetic and friendly',
    goal: spec.goal || 'Get more followers',
    lengthSec: Number(spec.lengthSec) || typeDef.defaultSec || 45,
    isDemo: Boolean(spec.url || spec.pageUrl || pageInfo),
    mode,
  }
  const format = normalizeFormat(spec.format)
  const quality = resolveQuality(spec.quality)
  const fps = normalizeFps(spec.fps, 30)
  const bpm = Math.max(60, Math.min(200, Number(spec.bpm) || (dir.bpm + (Number(genes.bpmShift) || 0))))
  const snapToBeat = Boolean(spec.snapToBeat)
  const layout = spec.layout && spec.layout !== 'auto' ? spec.layout : (genes.layout || dir.layout || 'default')
  const frame = spec.frame && spec.frame !== 'auto' ? spec.frame : dir.frame
  const requestedTransition = String(spec.transition || '').toLowerCase()
  const explicitTransition = TRANSITION_STYLES.includes(requestedTransition) ? requestedTransition : ''
  const transition = explicitTransition || (spec.transition && spec.transition !== 'auto' ? spec.transition : (genes.transition || dir.transition))
  const requestedMotion = String(spec.motion || '').toLowerCase()
  const motion = MOTION_PRESET_NAMES.includes(requestedMotion) ? requestedMotion : ''
  const accentColor = normalizeHexColor(spec.accentColor)
  const grain = ATMOSPHERE_LEVELS.includes(String(spec.grain || '').toLowerCase()) ? String(spec.grain).toLowerCase() : 'subtle'
  const vignette = ATMOSPHERE_LEVELS.includes(String(spec.vignette || '').toLowerCase()) ? String(spec.vignette).toLowerCase() : 'subtle'
  const particles = spec.particles !== false
  const watermark = String(spec.watermark || '').trim().slice(0, 48)
  const musicVolume = spec.musicVolume === undefined || spec.musicVolume === '' || !Number.isFinite(Number(spec.musicVolume)) ? undefined : Math.max(0, Math.min(1.5, Number(spec.musicVolume)))
  const sfxVolume = spec.sfxVolume === undefined || spec.sfxVolume === '' || !Number.isFinite(Number(spec.sfxVolume)) ? undefined : Math.max(0, Math.min(1.5, Number(spec.sfxVolume)))
  const sfx = spec.sfx !== false
  const rate = typeDef.voiceRate || voice.rate
  const pageDisplayFont = pageInfo ? (pageInfo.displayFont || pageInfo.fontFamily || '') : ''
  const pageBodyFont = pageInfo ? (pageInfo.fontFamily || '') : ''
  const design = {
    id: dir.id, name: dir.name, tagline: dir.tagline,
    displayFont: brand?.fontFamily || pageDisplayFont || dir.displayFont, displayWeight: dir.displayWeight,
    bodyFont: brand?.fontFamily || pageBodyFont || dir.bodyFont, bodyWeight: dir.bodyWeight,
    monoFont: dir.monoFont, displayTracking: dir.displayTracking,
    uppercase: dir.uppercase, titleAlign: genes.titleAlign || dir.titleAlign,
    cardStyle: genes.cardStyle || dir.cardStyle, stageGrammar: genes.stageGrammar || dir.stageGrammar || 'full-bleed-editorial',
    decoration: genes.decoration || dir.decoration,
    transition, motionPace: genes.motionPace || 'steady', seed: dir.seed,
  }
  console.log(`\n🎨 Creative direction: ${dir.name} — ${dir.tagline} (${dir.id} · ${geneSel.variant} ${geneSel.label} · voice ${voice.name} · ${music} @ ${bpm} BPM)`)

  console.log('\n🧭 Building plan…')
  const plan = generatePlan(brief)
  const hooks = buildHooks(brief)

  let scenes
  let fixedChanges = []
  let loadedStoryboard = null
  let creativeBrief = null
  let storyboardOptions = null
  if (spec.storyboardPath) {
    loadedStoryboard = JSON.parse(await readFile(resolve(spec.storyboardPath), 'utf8'))
    console.log(`📋 Loaded editable storyboard from ${spec.storyboardPath}…`)
    const rawScenes = Array.isArray(loadedStoryboard.scenes) ? loadedStoryboard.scenes : []
    scenes = enrichScenesWithVisuals(rawScenes.map((s, i) => ({
      ...s,
      id: s.id || `scene-${i + 1}`,
      role: s.role || (i === 0 ? 'Hook' : i === rawScenes.length - 1 ? 'CTA' : 'Point'),
      text: String(s.narration || s.text || '').trim(),
      narration: String(s.narration || s.text || '').trim(),
      onScreenText: String(s.onScreenText || s.headline || '').trim(),
      headline: String(s.onScreenText || s.headline || '').trim(),
      visual: String(s.visual || s.goal || brief.idea).trim(),
      themeId: s.themeId || theme,
    })), { ...brief, isDemo: Boolean(spec.url || loadedStoryboard.mode !== 'short') })
  } else if (Array.isArray(spec.scenes) && spec.scenes.length > 0) {
    console.log('✍️  Using custom scenes from spec…')
    scenes = enrichScenesWithVisuals(spec.scenes.map((s, i) => ({
      ...s,
      id: s.id || `scene-${i + 1}`,
      role: s.role || (i === 0 ? 'Hook' : i === spec.scenes.length - 1 ? 'CTA' : 'Point'),
      text: String(s.narration || s.text || '').trim(),
      visual: String(s.visual || s.goal || brief.idea).trim(),
      themeId: s.themeId || theme,
    })), { ...brief, isDemo: true })
  } else if (pageInfo) {
    console.log('🧱 Storyboarding from the captured webpage…')
    scenes = buildPageStoryboard(pageInfo, { ...spec, idea: effectiveIdea }, { format, quality, rate })
    scenes = scenes.map((s) => ({ ...s, themeId: theme }))
  } else {
    const repoDir = spec.cwd || process.cwd()
    const pkg = await readFile(join(repoDir, 'package.json'), 'utf8').then((s) => JSON.parse(s)).catch(() => null)
    const readme = await readFile(join(repoDir, 'README.md'), 'utf8').catch(() => '')
    creativeBrief = generateCreativeBrief({ ...brief, url: spec.url }, {
      repoName: pkg?.name || '',
      description: pkg?.description || '',
      pkgPath: pkg ? join(repoDir, 'package.json') : '',
      readmePath: readme ? join(repoDir, 'README.md') : '',
      readmeText: readme || '',
      scripts: pkg?.scripts || null,
    })
    console.log('\n📝 Creative Brief:')
    console.log(`   Audience : ${creativeBrief.audience.text} [${creativeBrief.audience.source}]`)
    console.log(`   Pain     : ${creativeBrief.pain.text} [${creativeBrief.pain.source}]`)
    console.log(`   Promise  : ${creativeBrief.promise.text} [${creativeBrief.promise.source}]`)
    console.log(`   Proof    : ${creativeBrief.proof.text} [${creativeBrief.proof.source}]`)

    const optsResult = generateStoryboardOptions(brief, creativeBrief, { format, quality, fps, voice: voice.id, brand: spec.brand })
    storyboardOptions = optsResult
    console.log('\n🎬 3 Scored Storyboard Options:')
    for (const opt of optsResult.options) {
      console.log(`   [${opt.index}] ${opt.title} (score ${opt.scores.overall}/100 · clarity ${opt.scores.clarity} · proof ${opt.scores.proof} · first3s ${opt.scores.first3s})`)
      console.log(`       Hook: "${opt.hook}"`)
    }

    let pickedIdx = Number(spec.pick)
    if (!(pickedIdx >= 1 && pickedIdx <= 3)) {
      const best = [...optsResult.options].sort((a, b) => b.scores.overall - a.scores.overall)[0]
      if (process.stdin.isTTY && process.stdout.isTTY && !spec.yes && !spec.nonInteractive) {
        const ans = await getRl().question(`\n👉 Pick storyboard [1/2/3] (Enter for #${best.index}): `).catch(() => '')
        const n = Number(String(ans || '').trim())
        pickedIdx = (n >= 1 && n <= 3) ? n : best.index
      } else {
        pickedIdx = best.index
      }
    }
    const chosen = optsResult.options.find((o) => o.index === pickedIdx) || optsResult.options[0]
    console.log(`   ✅ Selected Option ${chosen.index}: ${chosen.title}`)
    const fixed = fixScript(chosen.storyboard.scenes, brief)
    scenes = fixed.scenes.map((s) => ({ ...s, themeId: theme }))
    fixedChanges = fixed.changes
  }

  scenes = scenes.map((s, i) => ({
    ...s,
    transition: explicitTransition || (spec.storyboardPath ? s.transition : (i === 0 ? (s.transition || 'fade') : (transition || s.transition))),
    stageGrammar: s.stageGrammar || genes.stageGrammar || dir.stageGrammar || 'full-bleed-editorial',
  }))

  const score = scoreScript(scenes, rate)
  console.log(`   Script check: ${score.overall}/100 (hook ${score.hook} · retention ${score.retention} · clarity ${score.clarity} · cta ${score.cta}) · ≈${score.estSeconds}s`)
  fixedChanges.forEach((c) => console.log(`   • ${c}`))

  const social = socialCaption(brief, scenes[0]?.text || brief.idea)
  await mkdir(outDir, { recursive: true })
  if (creativeBrief) {
    await writeFile(join(outDir, 'creative-brief.json'), JSON.stringify(creativeBrief, null, 2))
  }
  if (storyboardOptions) {
    await writeFile(join(outDir, 'storyboard-options.json'), JSON.stringify(storyboardOptions, null, 2))
  }

  if (spec.photos === true && !spec.url) {
    scenes = scenes.map((s, i) => ({ ...s, imageSeed: `${slugify(brief.idea)}-${i}` }))
  }

  for (const sc of scenes) {
    if (Array.isArray(sc.liveCommands) && sc.liveCommands.length > 0) {
      console.log(`💻 Capturing live terminal output (${sc.liveCommands[0]})…`)
      sc.visualType = 'terminal'
      sc.shot = 'terminal'
      sc.terminalLines = await captureTerminalCommands(sc.liveCommands, { cwd: spec.cwd || process.cwd() })
      sc.evidence = { kind: 'terminal-output', source: String(sc.liveCommands[0]) }
    }
  }

  const storyboard = loadedStoryboard
    ? { ...loadedStoryboard, scenes }
    : createStoryboard(brief, scenes, { format, quality, fps, voice: voice.id, brand: spec.brand })
  const sbCheck = validateStoryboard(storyboard, { mode, allowRepeatedShots: true })
  if (!sbCheck.valid) {
    throw new Error(`Storyboard validation failed:\n  - ${sbCheck.errors.join('\n  - ')}`)
  }
  if (sbCheck.warnings.length) {
    console.log('   ⚠️ Storyboard warnings:')
    sbCheck.warnings.forEach((w) => console.log(`      • ${w}`))
  }
  await writeFile(join(outDir, 'storyboard.json'), JSON.stringify(storyboard, null, 2))
  if (spec.storyboardOnly) {
    console.log(`📋 Storyboard saved to ${join(outDir, 'storyboard.json')}`)
    return { outDir, storyboard, eval: { passed: true, checks: [] }, spec: { ...brief, format, voice: voice.id } }
  }

  // Voiceover clips (mixed into the video by the renderer/editor)
  let voiceClips = []
  let voiceDurations = []
  let voiceDir = join(outDir, 'voice')
  let voiceNote = 'silent (captions only)'
  let voiceoverError = ''
  const voMode = ['off', 'edge', 'sapi', 'elevenlabs', 'piper', 'kokoro'].includes(spec.voiceover) ? spec.voiceover : 'auto'
  if (voMode !== 'off') {
    try {
      console.log('🎙️  Recording voiceover…')
      const gen = await generateClips(scenes, { ...voice, rate }, { mode: voMode, outDir: voiceDir, apiKey: spec.elevenLabsKey, gapSec: typeDef.gapSec })
      if (gen && gen.clips.length) {
        voiceClips = gen.clips
        voiceDurations = snapToBeat
          ? (gen.durations || []).map((d) => snapDurationToBeat(d, bpm, 2))
          : (gen.durations || [])
        if (snapToBeat) {
          let acc = 0
          voiceClips.forEach((c, idx) => { c.offset = acc; c.duration = voiceDurations[idx]; acc += voiceDurations[idx] })
        }
        voiceDir = gen.dir
        voiceNote = gen.note
        console.log(`   ${gen.note} — ${gen.clips.length} scene clips in voice/`)
      } else {
        voiceoverError = 'No voiceover provider available'
        console.log('   ⚠️ voiceover unavailable here — rendering silent with burned-in captions.')
      }
    } catch (e) {
      voiceoverError = e.message || String(e)
      console.log(`   ⚠️ voiceover failed (${voiceoverError}) — rendering silent.`)
    }
  }

  const scriptTxt = [
    'VIDSMITH - SCRIPT',
    `"${brief.idea}"`,
    `Platform: ${brief.platform} · Format: ${format} · Length target: ${brief.lengthSec}s · Voice: ${voice.name} (${voice.gender}, ${voice.label})`,
    `Viral score: ${score.overall}/100`,
    '',
    ...scenes.map((sc, i) => `SCENE ${i + 1} [${sc.role}] (≈${Math.round(estimateSeconds(sc.text, rate))}s)\n${sc.text}\nVisual: ${sc.visual}`),
    '',
    '--- POSTING CAPTION ---',
    social.caption,
  ].join('\n')

  const planMd = ['# Plan', '', ...plan.map((p) => `## ${p.title}\n${p.detail}`), '', '## Hook options', ...hooks.map((h, i) => `${i + 1}. ${h}`)].join('\n')

  const srtPath = join(outDir, 'captions.srt')
  await writeFile(join(outDir, 'script.txt'), scriptTxt)
  await writeFile(join(outDir, 'plan.md'), planMd)
  await writeFile(srtPath, buildSrt(scenes, rate, voiceDurations, voiceClips))
  let timingAcc = 0
  const sceneTimings = scenes.map((sc, i) => {
    const dur = voiceDurations[i] || estimateSeconds(sc.text, rate)
    const start = voiceClips[i]?.offset ?? timingAcc
    timingAcc = Math.max(timingAcc, start + dur)
    return { id: sc.id, start, duration: dur }
  })
  const [outWidth, outHeight] = videoSize(format, quality)
  const resolvedSpec = {
    ...spec,
    ...brief,
    format,
    quality,
    fps,
    bpm,
    snapToBeat,
    layout,
    frame,
    voice: voice.id,
    accent: voice.accent,
    gender: voice.gender,
    theme,
    background,
    captionStyle,
    transition,
    motion: motion || undefined,
    accentColor: accentColor || undefined,
    grain,
    vignette,
    particles,
    watermark: watermark || undefined,
    musicVolume,
    sfxVolume,
    sfx,
    music,
    vibe: dir.id,
    vibeName: dir.name,
    variant: geneSel.variant,
    genes,
    musicSeed: dir.seed,
    badge,
    emojis,
    voiceover: voMode,
    url: (spec.pageUrl ? undefined : (spec.url || undefined)),
    pageUrl: spec.pageUrl || undefined,
    html: spec.html || undefined,
    page: pageInfo || undefined,
    cmd: spec.cmd || undefined,
    steps: spec.steps || undefined,
    displayUrl: spec.displayUrl || undefined,
    cwd: spec.cwd || undefined,
    customTheme: spec.customTheme || undefined,
    logo: spec.logo || undefined,
    musicTrack: spec.musicTrack || undefined,
    mp4: spec.mp4,
    deterministic: spec.deterministic,
    lengthSec: brief.lengthSec,
    mode,
  }
  for (const k of ['_noLearn', '_noRefine', '_visionFixed']) delete resolvedSpec[k]
  if (resolvedSpec.storyboardPath && resolve(resolvedSpec.storyboardPath) === resolve(join(outDir, 'storyboard.json'))) {
    delete resolvedSpec.storyboardPath
  }
  await writeFile(join(outDir, 'project.json'), JSON.stringify({
    spec: resolvedSpec,
    hooks, plan, scenes, score, social,
    timings: sceneTimings,
    durationSec: Number(timingAcc.toFixed(3)),
    width: outWidth,
    height: outHeight,
    voiceover: voiceNote,
    voiceoverError: voiceoverError || undefined,
  }, null, 2))
  const checklist = brief.isDemo
    ? `- [ ] Verify audio + screen clicks align\n- [ ] Add link to live repo/app in description\n- [ ] Reply to early comments & feedback\n- [ ] Viral score at export: ${score.overall}/100`
    : `- [ ] Watch for the loop (last line to first line)\n- [ ] Pin a comment: "Part 2 tomorrow. Follow so you don't miss it."\n- [ ] Reply to first comments within 15 minutes\n- [ ] Viral score at export: ${score.overall}/100`
  const chapters = buildChapters(scenes, rate, voiceDurations)
  await writeFile(join(outDir, 'POSTING.md'), `# Post this video\n\n## Caption\n${social.caption}\n\n## Chapters\n\`\`\`\n${chapters}\n\`\`\`\n\n## Checklist\n${checklist}\n`)

  const outWebm = join(outDir, 'video.webm')
  const outMp4 = join(outDir, 'video.mp4')
  const outPreview = join(outDir, 'preview.png')
  const outThumbnail = join(outDir, 'thumbnail.png')
  const rawCapture = join(outDir, 'raw-capture.webm')
  const logoAsset = await loadDataUri(spec.logo)
  const musicAsset = await loadDataUri(spec.musicTrack)
  const ffmpegAvailable = await hasFfmpeg()

  let screenVideoPath = ''
  let captureEvents = []
  let screenStartOffset = 0
  const captureDurations = voiceDurations.length === scenes.length
    ? voiceDurations
    : scenes.map((s) => estimateSeconds(s.text, rate))
  if (spec.url && !pageInfo) {
    console.log(`🎥 Recording live app (${spec.url}) via Playwright…`)
    const cap = await captureApp({
      url: spec.url,
      cmd: spec.cmd,
      cwd: spec.cwd || process.cwd(),
      steps: spec.steps || [],
      sceneDurations: captureDurations,
      format,
      quality,
      durationSec: Math.max(8, timingAcc),
      outVideo: rawCapture,
    })
    screenVideoPath = rawCapture
    captureEvents = cap.events || []
    screenStartOffset = cap.startOffsetSec || 0
    if (cap.warnings?.length) {
      console.log('   ⚠️ capture warnings:')
      cap.warnings.forEach((w) => console.log(`      • ${w}`))
    }
  }

  const useDeterministic = !screenVideoPath && ffmpegAvailable && spec.mp4 !== false && spec.deterministic !== false
  if (useDeterministic) {
    console.log(`🎬 Rendering deterministic ${quality} @ ${fps}fps MP4 (frame-stepped)…`)
    let lastPct = -1
    await renderVideoDeterministic({
      scenes, format, rate, clips: voiceClips, voiceDir, events: captureEvents,
      idea: brief.idea,
      appUrl: spec.displayUrl || (spec.url && !/localhost|127\.0\.0\.1/.test(spec.url) ? spec.url : ''),
      captionStyle, theme, customTheme, background, frame, badge, emojis, music, bpm, snapToBeat, layout,
      quality, fps, logoDataUrl: logoAsset ? logoAsset.dataUrl : '',
      musicTrack: musicAsset ? { b64: musicAsset.b64, mime: musicAsset.mime } : null,
      design, defaultTransition: transition, musicSeed: dir.seed,
      accentColor, motion, grain, vignette, particles, watermark,
      musicVolume, sfxVolume, sfx,
      outMp4, outPreview, outThumbnail,
      onProgress: (pct) => {
        if (pct !== lastPct && pct % 10 === 0) { console.log(`   rendering… ${pct}%`); lastPct = pct }
      },
    })
  } else {
    console.log('🎬 Compositing video (voiceover + captions + framing)…')
    let lastPct = -1
    await renderVideo({
      scenes, format, rate, clips: voiceClips, events: captureEvents, screenVideoPath,
      idea: brief.idea,
      appUrl: spec.displayUrl || (spec.url && !/localhost|127\.0\.0\.1/.test(spec.url) ? spec.url : ''),
      captionStyle, theme, customTheme, background, frame, badge, emojis, music, bpm, snapToBeat, layout,
      quality, fps, screenStartOffset,
      logoDataUrl: logoAsset ? logoAsset.dataUrl : '',
      musicTrack: musicAsset ? { b64: musicAsset.b64, mime: musicAsset.mime } : null,
      design, defaultTransition: transition, musicSeed: dir.seed,
      accentColor, motion, grain, vignette, particles, watermark, sfx,
      outVideo: outWebm, outPreview, outThumbnail,
      onProgress: (pct) => {
        if (pct !== lastPct && pct % 10 === 0) { console.log(`   rendering… ${pct}%`); lastPct = pct }
      },
    })

    if (ffmpegAvailable && spec.mp4 !== false) {
      console.log('🎬 Exporting MP4 (H.264/AAC via ffmpeg)…')
      await editVideo({ inputVideo: outWebm, srtPath: null, clips: [], outMp4, outPreview }).catch((e) => {
        console.log(`   ⚠️ MP4 conversion failed: ${e.message}`)
      })
    } else if (!ffmpegAvailable && spec.mp4 !== false) {
      console.log('   ⚠️ ffmpeg not found — cannot export MP4. Install with: pip install imageio-ffmpeg')
    }
  }

  let primaryVideo = 'video.webm'
  try { if ((await stat(outMp4)).size > 0) primaryVideo = 'video.mp4' } catch { /* use webm */ }

  const safeIdea = escapeHtml(brief.idea)
  const safeVideoFile = escapeHtml(primaryVideo)
  await writeFile(join(outDir, 'embed.html'), `<figure class="vidsmith-video">\n  <video controls playsinline poster="preview.png" src="${safeVideoFile}" style="width:100%;max-width:480px;border-radius:12px"></video>\n  <figcaption>${safeIdea}</figcaption>\n</figure>\n`)
  await writeFile(join(outDir, 'player.html'), `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${safeIdea}</title><style>body{margin:0;background:#101014;color:#f4f4f5;font-family:system-ui,sans-serif;display:grid;place-items:center;min-height:100vh;padding:24px}video{width:min(92vw,720px);border-radius:16px}h1{font-size:18px;text-align:center} .links{text-align:center;margin-top:12px} a{color:#ff4d24}</style></head><body><main><h1>${safeIdea}</h1><video controls playsinline poster="preview.png" src="${safeVideoFile}"></video><p class="links"><a href="script.txt">Script</a> · <a href="captions.srt">Captions (.srt)</a> · <a href="POSTING.md">Posting checklist</a></p></main></body></html>`)

  let evalRes = await evaluateOutput(outDir)
  if (!spec._visionFixed && evalRes.frames?.length) {
    const vr = await visionReviewFrames(evalRes.frames, storyboard).catch(() => ({ available: false }))
    if (vr.available && vr.fix && Number.isInteger(vr.fix.sceneIndex) && storyboard.scenes[vr.fix.sceneIndex]) {
      console.log(`\n👁️  Vision review flagged Scene ${vr.fix.sceneIndex + 1} (${vr.issue}) — applying one storyboard fix…`)
      const targetScene = storyboard.scenes[vr.fix.sceneIndex]
      if (vr.fix.suggestedOnScreenText) {
        targetScene.onScreenText = String(vr.fix.suggestedOnScreenText).trim()
        targetScene.headline = targetScene.onScreenText
      }
      await writeFile(join(outDir, 'storyboard.json'), JSON.stringify(storyboard, null, 2))
      return buildOutputs({ ...spec, vibe: dir.id, variant: geneSel.variant, genes, storyboardPath: join(outDir, 'storyboard.json'), _visionFixed: true }, outDir)
    }
  }

  const refineRounds = spec._noRefine ? 0 : (spec.refine === false ? 0 : (spec.refine === undefined || spec.refine === true ? 1 : Math.max(0, Math.min(5, Number(spec.refine) || 0))))
  let critiqueReport = null
  if (refineRounds > 0 && !spec.storyboardOnly) {
    console.log(`\n🎬 Refining: critique pass up to ${refineRounds} round${refineRounds > 1 ? 's' : ''} (auto-fix + re-render weak scenes)…`)
    critiqueReport = await critiqueOutput(outDir, {
      rerender: true,
      maxRounds: refineRounds,
      rerenderFn: async (_sb, sbPath) => {
        await buildOutputs({ ...spec, vibe: dir.id, variant: geneSel.variant, genes, storyboardPath: sbPath, _noRefine: true, _noLearn: true, _visionFixed: true }, outDir)
      },
    })
    if (critiqueReport.fixesApplied?.length) {
      console.log(`   ✏️  Applied ${critiqueReport.fixesApplied.length} fix(es)${critiqueReport.rerendered ? ' and re-rendered' : ''}.`)
      for (const f of critiqueReport.fixesApplied) console.log(`      • ${f}`)
    } else {
      console.log('   ✅ No fixable scene issues found.')
    }
    evalRes = await evaluateOutput(outDir)
  }

  console.log('\n🔎 Evaluation:')
  for (const c of evalRes.checks) {
    const icon = c.status === 'PASS' ? '✅' : c.status === 'WARN' ? '⚠️' : '❌'
    console.log(`   ${icon} ${c.name.padEnd(24)} ${c.detail}`)
  }

  if (learnEnabled && ledgerPath) {
    const record = await recordOutcomeToFile({
      idea: directionIdea || brief.idea || effectiveIdea,
      mode,
      format,
      vibe: dir.id,
      variant: geneSel.variant,
      genes,
      seed: dir.seed,
      eval: evalRes,
      critique: critiqueReport ? {
        passed: critiqueReport.passed,
        highCount: critiqueReport.highCount,
        medCount: critiqueReport.medCount,
        problems: critiqueReport.problems,
        fixesApplied: critiqueReport.fixesApplied,
      } : null,
      durationSec: evalRes.durationSec,
    }, { path: ledgerPath, ledger }).catch(() => null)
    if (record?.scored) {
      console.log(`\n🧠 Learned: ${dir.id}/${geneSel.variant} → reward ${record.scored.reward.toFixed(2)} (score ${record.scored.score}/100) · ledger ${ledgerPath}`)
    }
  }

  const files = {}
  for (const f of ['video.mp4', 'video.webm', 'preview.png', 'thumbnail.png', 'eval.json', 'critique.json', 'script.txt', 'captions.srt', 'project.json', 'plan.md', 'POSTING.md', 'embed.html', 'player.html']) {
    try { files[f] = (await stat(join(outDir, f))).size } catch { /* optional */ }
  }
  console.log('\n✅ Done! Output in:', resolve(outDir))
  for (const [f, sz] of Object.entries(files)) console.log(`   ${f.padEnd(16)} ${sz ? (sz / 1024).toFixed(1) + ' KB' : 'MISSING!'}`)
  console.log(`\nScore ${score.overall}/100 · ≈${score.estSeconds}s · Voice: ${voice.name} (${voice.gender}, ${voice.accentLabel}) · Format: ${format} · Vibe: ${dir.name} (${geneSel.variant}) · Theme: ${theme} · Frame: ${frame} · 🎙️ ${voiceNote}`)
  return { outDir, score, files, eval: evalRes, critique: critiqueReport, variant: geneSel.variant, genes, spec: { ...brief, format, voice: voice.id, vibe: dir.id, variant: geneSel.variant, theme, frame, background, transition } }
}

function execAsync(cmd, args, cwd) {
  return new Promise((res, rej) => {
    execFile(cmd, args, { cwd, timeout: 180000 }, (err, stdout, stderr) => {
      if (err) rej(new Error(stderr || stdout || err.message))
      else res(stdout)
    })
  })
}

export async function extractProductBrand(repoDir) {
  if (!repoDir) return null
  const cssFiles = ['src/index.css', 'src/App.css', 'src/styles/globals.css', 'app/globals.css', 'index.html']
  let cssBlob = ''
  for (const rel of cssFiles) {
    const content = await readFile(join(repoDir, rel), 'utf8').catch(() => '')
    if (content) cssBlob += '\n' + content
  }
  const bgMatch = cssBlob.match(/--(?:color-)?(?:bg|background|bone|paper|cream|surface)\s*:\s*(#[0-9a-fA-F]{3,8})/i)
  const fgMatch = cssBlob.match(/--(?:color-)?(?:fg|foreground|ink|text)\s*:\s*(#[0-9a-fA-F]{3,8})/i)
  const accentMatch = cssBlob.match(/--(?:color-)?(?:accent|signal|primary|brand)\s*:\s*(#[0-9a-fA-F]{3,8})/i)
  const themeFontMatch = cssBlob.match(/--font-(?:display|sans)\s*:\s*([^;}\n]+)/i)
  const fontMatch = themeFontMatch || cssBlob.match(/font-family\s*:\s*([^;}\n]+)/i)

  let logo = ''
  for (const rel of ['public/logo.svg', 'public/logo.png', 'public/favicon.svg', 'public/favicon.png', 'src/assets/logo.svg', 'src/assets/logo.png']) {
    try {
      const st = await stat(join(repoDir, rel))
      if (st.size > 0) { logo = join(repoDir, rel); break }
    } catch { /* try next */ }
  }

  const hasColors = Boolean(bgMatch || fgMatch || accentMatch)
  const theme = hasColors ? {
    ...(bgMatch ? { bg: bgMatch[1] } : {}),
    ...(fgMatch ? { fg: fgMatch[1] } : {}),
    ...(accentMatch ? { accent: accentMatch[1] } : {}),
  } : null
  const rawFont = fontMatch ? fontMatch[1].trim() : ''
  const fontFamily = rawFont && !/system-ui|sans-serif|serif|monospace/i.test(rawFont)
    ? `${rawFont}, "Segoe UI", system-ui, sans-serif`
    : rawFont
  if (!theme && !fontFamily && !logo) return null
  return { theme, fontFamily, logo }
}

export async function inspectRepoForSpec(repoDir, fallbackIdea = '') {
  const pkg = await readFile(join(repoDir, 'package.json'), 'utf8').then((s) => JSON.parse(s)).catch(() => null)
  const readme = await readFile(join(repoDir, 'README.md'), 'utf8').catch(() => '')
  const h1 = readme.match(/^#\s+(.+)$/m)?.[1]?.trim() || ''
  const name = pkg?.name || h1 || 'Project Demo'
  const desc = pkg?.description || ''
  const idea = fallbackIdea || (desc ? `${name}: ${desc.slice(0, 64)}` : `${name} Walkthrough`)

  const files = await readdir(repoDir).catch(() => [])
  const pm = files.includes('pnpm-lock.yaml') ? 'pnpm'
    : files.includes('yarn.lock') ? 'yarn'
      : files.includes('bun.lock') || files.includes('bun.lockb') ? 'bun'
        : 'npm'

  const scripts = pkg?.scripts || {}
  const deps = { ...(pkg?.dependencies || {}), ...(pkg?.devDependencies || {}) }
  const scriptName = ['dev', 'start', 'serve', 'preview'].find((k) => typeof scripts[k] === 'string' && scripts[k].trim())
  const scriptBody = scriptName ? String(scripts[scriptName]).toLowerCase() : ''
  const has = (dep) => Boolean(deps[dep])

  let stack = ''
  let port = 0
  if (has('next') || /\bnext\s+dev\b/.test(scriptBody)) { stack = 'next'; port = 3000 }
  else if (has('nuxt') || /\bnuxt\s+dev\b/.test(scriptBody)) { stack = 'nuxt'; port = 3000 }
  else if (has('astro') || /\bastro\s+dev\b/.test(scriptBody)) { stack = 'astro'; port = 4321 }
  else if (has('@angular/core') || /\bng\s+serve\b/.test(scriptBody)) { stack = 'angular'; port = 4200 }
  else if (has('react-scripts') || /\breact-scripts\s+start\b/.test(scriptBody)) { stack = 'cra'; port = 3000 }
  else if (has('@remix-run/dev') || /\bremix\s+(dev|vite)\b/.test(scriptBody)) { stack = 'remix'; port = 3000 }
  else if (has('vite') || /\bvite\b/.test(scriptBody)) { stack = 'vite'; port = 5173 }
  else if (has('vue-cli-service') || /\bvue-cli-service\s+serve\b/.test(scriptBody)) { stack = 'vue-cli'; port = 8080 }
  else if (/\bhttp-server\b|\bserve\b|\bwebpack-dev-server\b/.test(scriptBody)) { stack = 'static'; port = 8080 }

  let cmd = ''
  if (scriptName) {
    const runner = pm === 'yarn' ? 'yarn' : pm === 'pnpm' ? 'pnpm' : pm === 'bun' ? 'bun' : 'npm'
    cmd = scriptName === 'start' && runner === 'npm' ? 'npm start' : `${runner} run ${scriptName}`
  }
  const url = port ? `http://localhost:${port}` : ''
  return { idea, cmd, url, cwd: repoDir, stack: stack || 'unknown', packageManager: pm, script: scriptName || '' }
}

async function writeRootIndex(outDir, results, spec) {
  const cards = results.map((r, i) => {
    const f = ['16:9', '9:16', '1:1'][i]
    const dir = ['16x9', '9x16', '1x1'][i]
    const rel = r?.outDir ? r.outDir.replace(outDir, '').replace(/^[\\/]+/, '').replace(/\\/g, '/') : dir
    return `<article><h2>${escapeHtml(f)}</h2><a href="${escapeHtml(rel)}/player.html"><video controls playsinline poster="${escapeHtml(rel)}/preview.png" src="${escapeHtml(rel)}/video.mp4"></video></a><p><a href="${escapeHtml(rel)}/video.mp4">Download MP4</a> · <a href="${escapeHtml(rel)}/player.html">Player</a> · <a href="${escapeHtml(rel)}/eval.json">Evaluation</a></p></article>`
  }).join('\n')
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(spec.idea || 'Vidsmith outputs')} — All formats</title><style>body{margin:0;padding:32px;background:#101014;color:#f4f4f5;font-family:system-ui,sans-serif}h1{letter-spacing:-.03em}main{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:24px}article{background:#17171d;border:1px solid #2a2a33;border-radius:14px;padding:16px}video{width:100%;border-radius:10px;background:#000}a{color:#ff6b45}</style></head><body><h1>${escapeHtml(spec.idea || 'Vidsmith outputs')}</h1><p>Three aspect ratios, one source spec.</p><main>${cards}</main></body></html>`
  await writeFile(join(outDir, 'index.html'), html)
}

async function runFormats(spec, outDir, allFormats) {
  if (!allFormats) return buildOutputs(spec, outDir)
  const formats = [
    { format: '16:9', dir: '16x9' },
    { format: '9:16', dir: '9x16' },
    { format: '1:1', dir: '1x1' },
  ]
  const results = []
  for (const f of formats) {
    console.log(`\n📐 Rendering ${f.format} -> ${join(outDir, f.dir)}`)
    results.push(await buildOutputs({ ...spec, format: f.format }, join(outDir, f.dir)))
  }
  await writeRootIndex(outDir, results, spec).catch(() => {})
  console.log(`\n🗂️  Root contact sheet: ${join(outDir, 'index.html')}`)
  return results
}

async function main() {
  const [cmd, ...rest] = process.argv.slice(2)
  const { flags, positional } = parseArgs(rest)

  if (cmd === 'pitch') {
    const idea = flags.idea || positional || 'Your Project'
    closeRl()
    const dirs = generateDirections({ idea, audience: flags.audience || 'developers' })
    console.log(`\n🎬 3 Creative Directions for "${idea}":\n`)
    dirs.forEach((d) => {
      console.log(`  ${d.title}`)
      console.log(`    Hook: ${d.hook}`)
      console.log(`    Config: mode=${d.mode} · layout=${d.layout} · transition=${d.transition} · music=${d.music} (${d.bpm} BPM)`)
      console.log(`    Flow: ${d.outline}\n`)
    })
    console.log('🎨 Full creative direction library (--vibe, "auto" picks one per idea):\n')
    DIRECTIONS.forEach((d) => {
      console.log(`  ${d.id.padEnd(18)} ${d.name.padEnd(18)} ${d.tagline}`)
      console.log(`  ${''.padEnd(18)} theme=${d.theme} · frame=${d.frame} · background=${d.background} · captions=${d.captionStyle} · voice=${d.voice} · music=${d.music} (${d.bpm} BPM)`)
    })
    return
  }

  if (cmd === 'voices') {
    console.log('🎙️  Vidsmith voices (Indian, US, UK — Male & Female)\n')
    VOICES.forEach((v) => console.log(`  ${v.id.padEnd(8)} ${v.name.padEnd(8)} ${v.gender.padEnd(7)} ${v.accentLabel.padEnd(15)} ${v.edgeVoice.padEnd(32)} ${v.label}`))
    closeRl()
    return
  }

  if (cmd === 'eval') {
    if (!positional) { console.error('Usage: node cli.js eval <output-dir>'); process.exit(1) }
    closeRl()
    const res = await evaluateOutput(resolve(positional))
    console.log(`\n🔎 Evaluation for ${resolve(positional)}: ${res.passed ? 'PASS' : 'FAIL'} (${res.fails} fails, ${res.warns} warns)`)
    for (const c of res.checks) {
      const icon = c.status === 'PASS' ? '✅' : c.status === 'WARN' ? '⚠️' : '❌'
      console.log(`   ${icon} ${c.name.padEnd(24)} ${c.detail}`)
    }
    if (!res.passed) process.exit(1)
    return
  }

  if (cmd === 'critique' || cmd === 'refine') {
    if (!positional) { console.error(`Usage: node cli.js ${cmd} <output-dir> [--rounds 2] [--no-rerender]`); closeRl(); process.exit(1) }
    closeRl()
    const absDir = resolve(positional)
    const proj = await readFile(join(absDir, 'project.json'), 'utf8').then((s) => JSON.parse(s)).catch(() => null)
    const rounds = cmd === 'refine' ? Math.max(1, Math.min(5, Number(flags.rounds ?? flags.refine) || 2)) : 1
    const report = await critiqueOutput(absDir, {
      rerender: flags['no-rerender'] !== 'true',
      maxRounds: rounds,
      rerenderFn: proj?.spec ? async (_sb, sbPath) => buildOutputs({ ...proj.spec, storyboardPath: sbPath, _noRefine: true, _noLearn: true, _visionFixed: true }, absDir) : null,
    })
    console.log(`\n🎬 Editorial Critique (${report.framesSampled} frames @ 1fps, ${report.iterations || 1} pass${(report.iterations || 1) > 1 ? 'es' : ''}): ${report.passed ? 'PASS' : 'NEEDS WORK'} (tech=${report.technicalPassed ? 'PASS' : 'FAIL'}, high=${report.highCount}, med=${report.medCount})`)
    console.log(`   Dimensions: hook=${report.dimensions.hook} · readability=${report.dimensions.readability} · proof=${report.dimensions.productProof} · variety=${report.dimensions.variety} · pacing=${report.dimensions.pacing}`)
    for (const r of report.rounds || []) {
      console.log(`   Round ${r.round}${r.final ? ' (final)' : ''}: score=${r.score} · passed=${r.passed ? 'PASS' : 'NEEDS WORK'} · tech=${r.fails} fail/${r.warns} warn · high=${r.high} med=${r.med}${r.fixesApplied?.length ? ` · ${r.fixesApplied.length} fix(es)` : ''}`)
    }
    for (const p of report.problems) {
      console.log(`   [${p.timestamp}] (${p.severity.toUpperCase()} · ${p.dimension}) ${p.problem}`)
      if (p.fix) console.log(`      → Fix: ${p.fix.reason}`)
    }
    if (report.fixesApplied.length) {
      console.log(`\n   ✏️  Applied ${report.fixesApplied.length} fix(es) to storyboard.json${report.rerendered ? ' and re-rendered' : ''}.`)
    }
    if (cmd === 'refine' && flags['no-learn'] !== 'true' && proj?.spec && proj.spec.learn !== false) {
      const ledgerPath = proj.spec.ledgerPath || defaultLedgerPath()
      if (ledgerPath) {
        const finalEval = await evaluateOutput(absDir)
        const rec = await recordOutcomeToFile({
          idea: proj.spec.idea || '',
          mode: proj.spec.mode || 'short',
          format: proj.spec.format || '',
          vibe: proj.spec.vibe || 'unknown',
          variant: proj.spec.variant || 'v0',
          genes: proj.spec.genes || null,
          eval: finalEval,
          critique: {
            passed: report.passed,
            highCount: report.highCount,
            medCount: report.medCount,
            problems: report.problems,
            fixesApplied: report.fixesApplied,
          },
          durationSec: finalEval.durationSec,
        }, { path: ledgerPath }).catch(() => null)
        if (rec?.scored) console.log(`   🧠 Refine recorded: ${proj.spec.vibe}/${proj.spec.variant || 'v0'} → score ${rec.scored.score}/100`)
      }
    }
    if (!report.passed) process.exit(1)
    return
  }

  if (cmd === 'learn') {
    closeRl()
    const path = flags.path || flags.ledger || defaultLedgerPath()
    if (flags.reset === 'true') {
      const ok = await saveLedger(emptyLedger(), path)
      console.log(ok ? `🧠 Reset learning ledger at ${path}` : '⚠️ Could not write ledger (learning disabled or path unavailable).')
      return
    }
    const ledger = await loadLedger(path)
    const summary = summarizeLedger(ledger)
    if (flags.json === 'true') {
      console.log(JSON.stringify({ path, ...summary }, null, 2))
      return
    }
    console.log(`\n🧠 Vidsmith learning ledger — ${path || '(disabled)'}`)
    console.log(`   ${summary.totalRuns} recorded run(s) · ${summary.arms.length} arm(s) · ${summary.ideas} idea(s)`)
    if (summary.arms.length) {
      console.log('\n   Direction / variant performance (by predicted reward):')
      const arms = [...summary.arms].sort((a, b) => b.predicted - a.predicted || b.pulls - a.pulls)
      for (const a of arms.slice(0, 20)) {
        console.log(`   ${a.key.padEnd(30)} pulls=${String(a.pulls).padEnd(3)} avg=${a.avgReward === null ? '—' : a.avgReward.toFixed(2)} predicted=${a.predicted.toFixed(2)} fails=${a.fails}`)
      }
    }
    if (summary.failures.length) {
      console.log('\n   Failure memory (mode:vibe):')
      for (const f of summary.failures.slice(0, 10)) {
        const sigs = Object.entries(f.signatures).map(([k, v]) => `${k}×${v}`).join(', ')
        console.log(`   ${f.key.padEnd(24)} failures=${f.count} · ${sigs || '—'}`)
      }
    }
    if (summary.recentRuns.length) {
      console.log('\n   Recent runs:')
      for (const r of summary.recentRuns.slice(0, 5)) {
        console.log(`   ${r.at.slice(0, 19).replace('T', ' ')}  ${String(r.vibe + '/' + r.variant).padEnd(26)} ${String(r.mode).padEnd(10)} score=${r.score} reward=${Number(r.reward).toFixed(2)}${r.clean ? ' clean' : ''}`)
      }
    }
    if (!summary.arms.length) console.log('\n   No runs recorded yet. Render a video and it will be scored and logged here.')
    return
  }

  if (cmd === 'review') {
    if (!positional) { console.error('Usage: node cli.js review <output-dir>'); closeRl(); process.exit(1) }
    closeRl()
    const srv = await startReviewServer(resolve(positional))
    console.log(`🎬 Vidsmith review timeline running at ${srv.url} (Ctrl+C to stop)`)
    return
  }

  if (cmd === 'create') {
    const spec = await interactiveSpec(flags)
    closeRl()
    const outDir = resolve(flags.out || join('vidsmith-output', slugify(spec.idea)))
    await runFormats(spec, outDir, flags['all-formats'] === 'true')
    return
  }

  if (cmd === 'demo') {
    let url = flags.url || positional
    let repoTmp = ''
    let cmdLine = flags.cmd
    let cwd = process.cwd()
    let detectedIdea = flags.idea
    if (flags.repo) {
      repoTmp = await mkdtemp(join(tmpdir(), 'vidsmith-repo-'))
      console.log(`📦 Cloning ${flags.repo}…`)
      await execAsync('git', ['clone', '--depth', '1', flags.repo, repoTmp], process.cwd())
      const info = await inspectRepoForSpec(repoTmp, flags.idea)
      detectedIdea = detectedIdea || info.idea
      cmdLine = cmdLine || info.cmd
      url = url || info.url
      cwd = info.cwd
      if (!url) {
        throw new Error(`Could not detect a dev server URL in the cloned repo (stack: ${info.stack}). Pass --url http://localhost:PORT and --cmd "...", or use --url directly.`)
      }
      console.log(`   Detected ${info.stack} (${info.packageManager})${info.script ? ` · script "${info.script}"` : ''} · ${url}`)
      if (cmdLine && await readFile(join(repoTmp, 'package.json'), 'utf8').catch(() => '')) {
        if (flags.install === 'true') {
          console.log('📥 Installing repo dependencies (--install, scripts disabled)…')
          await execAsync('npm', ['install', '--ignore-scripts', '--silent'], repoTmp).catch((e) => {
            console.log(`   ⚠️ npm install failed: ${String(e.message).slice(0, 180)}`)
          })
        } else {
          console.log('   ℹ️ Dependencies not installed automatically. If the dev server fails, pre-install them or pass --install (runs npm install --ignore-scripts).')
        }
      }
    }
    if (!url) { console.error('Usage: node cli.js demo (--url http://localhost:5173 | --repo <github-url>) [--cmd "npm run dev"] [--install] [--mode launch|hackathon|tutorial|walkthrough] [--idea "..."] [--format 16:9] [--all-formats] [--out DIR]'); closeRl(); process.exit(1) }
    const demoMode = flags.mode || 'launch'
    const spec = {
      idea: detectedIdea || `Live demo of ${url}`,
      audience: flags.audience || 'developers and creators',
      platform: flags.platform || 'YouTube',
      format: flags.format || '16:9',
      lengthSec: (flags.length || flags.lengthSec) ? Number(flags.length || flags.lengthSec) : undefined,
      mode: demoMode,
      voice: flags.voice || 'auto',
      accent: flags.accent || '',
      gender: flags.gender || '',
      vibe: flags.vibe || flags.direction || 'auto',
      seed: flags.seed,
      theme: flags.theme || undefined,
      frame: flags.frame || undefined,
      background: flags.background || flags.bg || undefined,
      layout: flags.layout || undefined,
      quality: flags.quality || '720p',
      fps: Number(flags.fps) || 30,
      tone: flags.tone || 'energetic and friendly',
      goal: flags.goal || 'Get more followers',
      captionStyle: flags.captionStyle || flags.captions || undefined,
      music: flags.music || undefined,
      badge: flags.badge === 'true',
      emojis: flags.emojis === 'true',
      voiceover: flags.voiceover || 'auto',
      displayUrl: flags.repo || undefined,
      url,
      cmd: cmdLine,
      cwd,
      bpm: flags.bpm !== undefined ? Number(flags.bpm) : undefined,
      snapToBeat: flagTrue(flags, 'snap-beat'),
      customTheme: undefined,
      logo: flags.logo || undefined,
      musicTrack: flags.musicTrack || undefined,
      elevenLabsKey: flags['elevenlabs-key'] || flags.elevenLabsKey || undefined,
    }
    applyRenderFlags(spec, flags)
    closeRl()
    const outDir = resolve(flags.out || join('vidsmith-output', slugify(spec.idea)))
    try {
      await runFormats(spec, outDir, flags['all-formats'] === 'true')
    } finally {
      if (repoTmp) await rm(repoTmp, { recursive: true, force: true }).catch(() => {})
    }
    return
  }

  if (cmd === 'page') {
    let repoDir = flags.cwd ? resolve(flags.cwd) : process.cwd()
    let idea = flags.idea || ''
    if (flags.repo) {
      repoDir = resolve(flags.repo)
      const info = await inspectRepoForSpec(repoDir, flags.idea)
      if (!idea) idea = info.idea
    }
    const spec = {
      idea,
      audience: flags.audience || '',
      platform: flags.platform || 'YouTube',
      format: flags.format || '16:9',
      lengthSec: (flags.length || flags.lengthSec) ? Number(flags.length || flags.lengthSec) : undefined,
      mode: 'webpage',
      voice: flags.voice || 'auto',
      accent: flags.accent || '',
      gender: flags.gender || '',
      vibe: flags.vibe || flags.direction || 'auto',
      seed: flags.seed,
      theme: flags.theme || undefined,
      frame: flags.frame || undefined,
      background: flags.background || flags.bg || undefined,
      layout: flags.layout || undefined,
      quality: flags.quality || '720p',
      fps: Number(flags.fps) || 30,
      tone: flags.tone || 'clear and confident',
      goal: flags.goal || 'Get people to try it',
      captionStyle: flags.captionStyle || flags.captions || undefined,
      music: flags.music || undefined,
      badge: flags.badge === 'true',
      emojis: flags.emojis === 'true',
      cmd: flags.cmd || undefined,
      cwd: repoDir,
      bpm: flags.bpm !== undefined ? Number(flags.bpm) : undefined,
      snapToBeat: flagTrue(flags, 'snap-beat'),
      logo: flags.logo || undefined,
      musicTrack: flags.musicTrack || undefined,
      elevenLabsKey: flags['elevenlabs-key'] || flags.elevenLabsKey || undefined,
    }
    applyRenderFlags(spec, flags)
    if (spec.url) { spec.pageUrl = spec.url; delete spec.url }
    closeRl()
    const slugSource = spec.idea || (spec.html ? spec.html.replace(/\.html?$/i, '') : '') || (spec.pageUrl ? spec.pageUrl.replace(/^https?:\/\//i, '') : '') || 'webpage'
    const outDir = resolve(flags.out || join('vidsmith-output', slugify(slugSource)))
    await runFormats(spec, outDir, flags['all-formats'] === 'true')
    return
  }

  if (cmd === 'run') {
    if (!positional) { console.error('Usage: node cli.js run <spec.json> [--all-formats] [--out DIR]'); closeRl(); process.exit(1) }
    const raw = JSON.parse(await readFile(positional, 'utf8'))
    const spec = raw && raw.spec && !raw.idea ? raw.spec : raw
    applyRenderFlags(spec, flags)
    closeRl()
    const outDir = resolve(flags.out || join('vidsmith-output', slugify(spec.idea || 'video')))
    await runFormats(spec, outDir, flags['all-formats'] === 'true')
    return
  }

  console.log(`Vidsmith CLI engine (terminal-only, zero dashboard)

Usage:
  node cli.js create [--idea "..."] [--format 16:9|9:16|1:1|landscape|portrait|square] [--vibe auto|<id>|random] [--seed X] [--accent in|us|uk] [--gender male|female] [--voice priya] [--theme editorial-light|clean-dark|warm-paper|forest-ink|slate-blue|custom|none] [--frame clean|none|minimal|browser|cinema|brutal|print|terminal] [--bg solid|subtle-gradient|paper|stripes|dots|scanlines|blueprint|gradient-mesh|vignette|sunburst|blocks|none] [--yes] [--all-formats] [--out DIR]
  node cli.js demo (--url http://localhost:5173 | --repo <github-url>) [--cmd "npm run dev"] [--install] [--idea "..."] [--mode launch|hackathon|tutorial|walkthrough] [--format 16:9] [--vibe auto|<id>|random] [--seed X] [--all-formats] [--cwd DIR] [--out DIR]
  node cli.js page [--url http://localhost:5173 [--cmd "npm run dev"] | --html landing.html | --repo DIR | --idea "Product — tagline"] [--format 16:9|9:16|1:1] [--vibe auto|<id>] [--seed X] [--all-formats] [--cwd DIR] [--out DIR]
  node cli.js run spec.json [--vibe auto|<id>|random] [--out DIR] [--all-formats]
  node cli.js eval <output-dir>
  node cli.js critique <output-dir> [--no-rerender]
  node cli.js refine <output-dir> [--rounds 2] [--no-rerender]
  node cli.js learn [--json] [--reset] [--path FILE]
  node cli.js review <output-dir>
  node cli.js voices
  node cli.js pitch --idea "..."

Creative direction:
  --vibe auto               pick a full visual + audio identity from the idea (default)
  --vibe <id>|random        force a direction, or pick randomly; --seed makes it repeatable
  Run "node cli.js pitch --idea \\"your idea\\"" to list every direction and its palette,
  typography, frame, background, captions, voice, and music style.
  ${DIRECTIONS.map((d) => `${d.id} (${d.music})`).join(', ')}

Render flags (create/demo/run):
  --mp4 | --no-mp4          force or disable H.264/AAC MP4 export
  --deterministic | --no-deterministic
                            frame-stepped renderer (default on when ffmpeg exists)
  --refine N | --no-refine  critique + auto-fix + re-render passes after rendering (default 1)
  --learn | --no-learn      read/update the learning ledger (default on)
  --ledger FILE             learning ledger path (default ~/.vidsmith/learning.json, or VIDSMITH_LEDGER_PATH)
  --quality 720p|1080p      output resolution
  --fps ${FPS_OPTIONS.join('|')} (12-60)
                            frame rate (60fps = smoothest motion)
  --motion ${MOTION_PRESET_NAMES.join('|')}
                            motion + camera energy preset (default: from design genes)
  --transition ${TRANSITION_STYLES.join('|')}
                            force one scene transition style across the whole video
  --color #RRGGBB           override the theme accent color (also --brandColor)
  --grain ${ATMOSPHERE_LEVELS.join('|')}   film grain intensity
  --vignette ${ATMOSPHERE_LEVELS.join('|')}   edge darkening intensity
  --particles | --no-particles   drifting ambient particles (default on)
  --watermark TEXT          text badge in the top-right corner
  --bpm 120 --snap-beat     music tempo and beat-snapped scene timing
  --music ${MUSIC_STYLES.join('|')}
                            procedural music bed
  --musicTrack FILE         custom audio track
  --musicVolume 0.22 --sfxVolume 0.45 --no-sfx   audio mix controls
  --logo FILE               watermark image
  --voiceover auto|edge|piper|kokoro|sapi|elevenlabs|off
                            voice backend (default: auto)
  --captionStyle bold|clean|neon|minimal|boxed|none
  --theme, --frame, --bg, --layout   override only the parts you want; the rest follow --vibe
  --displayUrl TEXT         browser chrome address shown in demo scenes
  --cwd DIR                 working directory for --cmd and capture steps
  --elevenlabs-key KEY      ElevenLabs API key (or ELEVENLABS_API_KEY)

Spec JSON keys: idea, audience, platform, format, lengthSec, voice, accent,
gender, vibe, seed, theme, customTheme, accentColor, background, frame,
captionStyle, transition, motion, grain, vignette, particles, watermark, music,
musicVolume, sfxVolume, sfx, badge, emojis, photos, voiceover, url, cmd, steps,
scenes, quality, fps, snapToBeat, bpm, logo, musicTrack, mp4, deterministic,
displayUrl, cwd.`)
  closeRl()
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => { console.error('\n❌', e.message || e); process.exit(1) })
}
