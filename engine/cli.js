#!/usr/bin/env node
// Vidsmith CLI engine.
//   node cli.js create                         → interactive: asks clarifications, then renders
//   node cli.js create --idea "..." --format portrait --voice zara --yes
//   node cli.js run spec.json [--out DIR]
//   node cli.js voices
import { createInterface } from 'node:readline/promises'
import { execFile } from 'node:child_process'
import { stdin as input, stdout as output } from 'node:process'
import { mkdir, mkdtemp, readFile, rm, writeFile, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  VOICES, buildChapters, buildHooks, buildSrt, estimateSeconds, fixScript, generateDirections, generatePlan,
  generateScript, normalizeAccent, normalizeFormat, normalizeGender, resolveQuality, resolveVoice, scoreScript, slugify, snapDurationToBeat, socialCaption,
} from './brain.js'
import { captureApp, captureTerminalCommands } from './capture.js'
import { editVideo, hasFfmpeg } from './edit.js'
import { evaluateOutput } from './eval.js'
import { renderVideo, renderVideoDeterministic } from './render.js'
import { startReviewServer } from './review.js'
import { generateClips } from './voice.js'

let rl = null
const getRl = () => (rl ||= createInterface({ input, output }))
const closeRl = () => { if (rl) { closeRl(); rl = null } }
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

const BOOL_FLAGS = new Set(['yes', 'badge', 'emojis', 'photos', 'no-mp4', 'all-formats', 'snap-beat', 'deterministic'])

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

  const mode = flags.mode || (nonInteractive ? 'launch' : await pick('4b. Video type / mode?', ['launch (product overview)', 'hackathon (problem -> live demo -> stack)', 'tutorial (step-by-step hands-on)', 'walkthrough (full app tour)'], 0)).split(' ')[0]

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
  if (!voiceId) {
    if (nonInteractive) {
      voiceId = resolveVoice('auto', { accent: accent || 'in', gender: gender || 'Female' }).id
    } else {
      if (!accent) {
        const accChoice = await pick('6. Voice accent?', ['Indian English (en-IN)', 'US English (en-US)', 'UK English (en-GB)', 'Any'], 0)
        accent = normalizeAccent(accChoice.split(' ')[0])
      }
      if (!gender) {
        const genChoice = await pick('7. Voice gender?', ['Female', 'Male', 'Any'], 0)
        gender = normalizeGender(genChoice)
      }
      const pool = VOICES.filter((v) => (!accent || v.accent === accent) && (!gender || v.gender === gender))
      const finalPool = pool.length ? pool : VOICES
      console.log('\n8. Pick a voice:')
      finalPool.forEach((v, i) => console.log(`   ${i + 1}. ${v.name} (${v.gender}, ${v.accentLabel}) — ${v.label} · ${v.bestFor}`))
      const a = await ask('Voice number or name', finalPool[0].name)
      const n = parseInt(a, 10)
      voiceId = (!Number.isNaN(n) && finalPool[n - 1]) ? finalPool[n - 1].id : a
    }
  }

  const theme = flags.theme || (nonInteractive ? 'editorial-light' : await pick('9. Visual theme?', ['editorial-light', 'clean-dark', 'warm-paper', 'forest-ink', 'slate-blue', 'none'], 0))
  const frame = flags.frame || (nonInteractive ? 'clean' : await pick('10. Screen/video frame?', ['clean', 'none', 'minimal', 'browser'], 0))
  const background = flags.background || flags.bg || (nonInteractive ? 'solid' : await pick('11. Background style?', ['solid', 'subtle-gradient', 'none'], 0))
  const layout = flags.layout || (nonInteractive ? 'default' : await pick('12. Layout style?', ['default', 'split'], 0))
  const tone = flags.tone || (nonInteractive ? 'energetic and friendly' : await pick('13. Tone?', ['energetic and friendly', 'calm expert', 'funny and fast', 'dramatic storyteller', 'motivational coach']))
  const goal = flags.goal || (nonInteractive ? 'Get more followers' : await pick('14. Goal?', ['Get more followers', 'Make people save the video', 'Get shares / sends', 'Drive comments', 'Sell something']))
  const captionStyle = flags.captionStyle || flags.captions || 'clean'

  const spec = {
    idea, audience, platform, format, lengthSec, mode,
    voice: voiceId, accent, gender,
    theme, frame, background, layout,
    tone, goal, captionStyle,
    music: flags.music || 'off',
    badge: flags.badge === 'true',
    emojis: flags.emojis === 'true',
    photos: flags.photos === 'true',
  }
  console.log('\n— Your spec —')
  console.log(JSON.stringify(spec, null, 2))
  if (!flags.yes) {
    const go = await ask('Proceed? (y/n)', 'y')
    if (!/^y/i.test(go)) { console.log('Cancelled. Nothing rendered.'); process.exit(0) }
  }
  return spec
}

async function buildOutputs(spec, outDir) {
  const voice = resolveVoice(spec.voice, { accent: spec.accent, gender: spec.gender })
  const theme = spec.theme || 'editorial-light'
  const background = spec.background || 'solid'
  const captionStyle = spec.captionStyle || 'clean'
  const music = spec.music || 'off'
  const badge = Boolean(spec.badge)
  const emojis = Boolean(spec.emojis)
  const mode = String(spec.mode || (spec.url ? 'launch' : 'short')).toLowerCase()
  const brief = {
    idea: spec.idea, audience: spec.audience || 'general audience',
    platform: spec.platform || 'YouTube Shorts',
    tone: spec.tone || 'energetic and friendly',
    goal: spec.goal || 'Get more followers',
    lengthSec: Number(spec.lengthSec) || 45,
    isDemo: Boolean(spec.url),
    mode,
  }
  const format = normalizeFormat(spec.format)
  const quality = resolveQuality(spec.quality)
  const fps = Number(spec.fps) === 60 ? 60 : 30
  const bpm = Math.max(60, Math.min(200, Number(spec.bpm) || 120))
  const snapToBeat = Boolean(spec.snapToBeat)
  const defaultLayout = (mode === 'launch' || mode === 'hackathon') && format === '16:9' && spec.url ? 'split' : 'default'
  const layout = spec.layout || defaultLayout
  const defaultFrame = mode === 'tutorial' ? 'none' : 'clean'
  const frame = spec.frame || defaultFrame
  const rate = voice.rate

  console.log('\n🧭 Building plan…')
  const plan = generatePlan(brief)
  const hooks = buildHooks(brief)

  let scenes
  let fixedChanges = []
  if (Array.isArray(spec.scenes) && spec.scenes.length > 0) {
    console.log('✍️  Using custom scenes from spec…')
    scenes = spec.scenes.map((s, i) => ({
      ...s,
      id: s.id || `scene-${i + 1}`,
      role: s.role || (i === 0 ? 'Hook' : i === spec.scenes.length - 1 ? 'CTA' : 'Point'),
      text: String(s.text || '').trim(),
      visual: String(s.visual || brief.idea).trim(),
      themeId: s.themeId || theme,
    }))
  } else {
    console.log('✍️  Writing script…')
    scenes = generateScript(brief, spec.hook || hooks[0])
    console.log('🔍 Checking & fixing script…')
    const fixed = fixScript(scenes, brief)
    scenes = fixed.scenes.map((s) => ({ ...s, themeId: theme }))
    fixedChanges = fixed.changes
  }

  const score = scoreScript(scenes, rate)
  console.log(`   Script check: ${score.overall}/100 (hook ${score.hook} · retention ${score.retention} · clarity ${score.clarity} · cta ${score.cta}) · ≈${score.estSeconds}s`)
  fixedChanges.forEach((c) => console.log(`   • ${c}`))

  const social = socialCaption(brief, scenes[0]?.text || brief.idea)
  await mkdir(outDir, { recursive: true })

  if (spec.photos === true && !spec.url) {
    scenes = scenes.map((s, i) => ({ ...s, imageSeed: `${slugify(brief.idea)}-${i}` }))
  }

  for (const sc of scenes) {
    if (Array.isArray(sc.liveCommands) && sc.liveCommands.length > 0) {
      console.log(`💻 Capturing live terminal output (${sc.liveCommands[0]})…`)
      sc.visualType = 'terminal'
      sc.terminalLines = await captureTerminalCommands(sc.liveCommands, { cwd: spec.cwd || process.cwd() })
    }
  }

  // Voiceover clips (mixed into the video by the renderer/editor)
  let voiceClips = []
  let voiceDurations = []
  let voiceDir = join(outDir, 'voice')
  let voiceNote = 'silent (captions only)'
  let voiceoverError = ''
  const voMode = ['off', 'edge', 'sapi', 'elevenlabs'].includes(spec.voiceover) ? spec.voiceover : 'auto'
  if (voMode !== 'off') {
    try {
      console.log('🎙️  Recording voiceover…')
      const gen = await generateClips(scenes, voice, { mode: voMode, outDir: voiceDir, apiKey: spec.elevenLabsKey })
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
  await writeFile(join(outDir, 'project.json'), JSON.stringify({
    spec: {
      ...brief,
      format,
      voice: voice.id,
      accent: voice.accent,
      gender: voice.gender,
      theme,
      background,
      frame,
      layout: spec.layout || 'default',
      captionStyle,
      music,
      badge,
      emojis,
      voiceover: voMode,
      url: spec.url || undefined,
    },
    hooks, plan, scenes, score, social,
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
  if (spec.url) {
    console.log(`🎥 Recording live app (${spec.url}) via Playwright…`)
    const cap = await captureApp({
      url: spec.url,
      cmd: spec.cmd,
      steps: spec.steps || [],
      sceneDurations: captureDurations,
      format,
      quality,
      durationSec: Math.max(8, score.estSeconds),
      outVideo: rawCapture,
    })
    screenVideoPath = rawCapture
    captureEvents = cap.events || []
    screenStartOffset = cap.startOffsetSec || 0
  }

  const useDeterministic = !screenVideoPath && ffmpegAvailable && spec.mp4 !== false && (spec.deterministic === true || fps === 60 || quality === '1080p')
  if (useDeterministic) {
    console.log(`🎬 Rendering deterministic ${quality} @ ${fps}fps MP4 (frame-stepped)…`)
    let lastPct = -1
    await renderVideoDeterministic({
      scenes, format, rate, clips: voiceClips, voiceDir, events: captureEvents,
      idea: brief.idea,
      appUrl: spec.displayUrl || (spec.url && !/localhost|127\.0\.0\.1/.test(spec.url) ? spec.url : ''),
      captionStyle, theme, customTheme: spec.customTheme || null, background, frame, badge, emojis, music, bpm, snapToBeat, layout,
      quality, fps, logoDataUrl: logoAsset ? logoAsset.dataUrl : '',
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
      captionStyle, theme, customTheme: spec.customTheme || null, background, frame, badge, emojis, music, bpm, snapToBeat, layout,
      quality, fps, screenStartOffset,
      logoDataUrl: logoAsset ? logoAsset.dataUrl : '',
      musicTrack: musicAsset ? { b64: musicAsset.b64, mime: musicAsset.mime } : null,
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

  await writeFile(join(outDir, 'embed.html'), `<figure class="vidsmith-video">\n  <video controls playsinline poster="preview.png" src="${primaryVideo}" style="width:100%;max-width:480px;border-radius:12px"></video>\n  <figcaption>${brief.idea.replace(/</g, '')}</figcaption>\n</figure>\n`)
  await writeFile(join(outDir, 'player.html'), `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${brief.idea.replace(/</g, '')}</title><style>body{margin:0;background:#101014;color:#f4f4f5;font-family:system-ui,sans-serif;display:grid;place-items:center;min-height:100vh;padding:24px}video{width:min(92vw,720px);border-radius:16px}h1{font-size:18px;text-align:center} .links{text-align:center;margin-top:12px} a{color:#ff4d24}</style></head><body><main><h1>${brief.idea.replace(/</g, '')}</h1><video controls playsinline poster="preview.png" src="${primaryVideo}"></video><p class="links"><a href="script.txt">Script</a> · <a href="captions.srt">Captions (.srt)</a> · <a href="POSTING.md">Posting checklist</a></p></main></body></html>`)

  const evalRes = await evaluateOutput(outDir)
  console.log('\n🔎 Evaluation:')
  for (const c of evalRes.checks) {
    const icon = c.status === 'PASS' ? '✅' : c.status === 'WARN' ? '⚠️' : '❌'
    console.log(`   ${icon} ${c.name.padEnd(24)} ${c.detail}`)
  }

  const files = {}
  for (const f of ['video.mp4', 'video.webm', 'preview.png', 'thumbnail.png', 'eval.json', 'script.txt', 'captions.srt', 'project.json', 'plan.md', 'POSTING.md', 'embed.html', 'player.html']) {
    try { files[f] = (await stat(join(outDir, f))).size } catch { /* optional */ }
  }
  console.log('\n✅ Done! Output in:', resolve(outDir))
  for (const [f, sz] of Object.entries(files)) console.log(`   ${f.padEnd(16)} ${sz ? (sz / 1024).toFixed(1) + ' KB' : 'MISSING!'}`)
  console.log(`\nScore ${score.overall}/100 · ≈${score.estSeconds}s · Voice: ${voice.name} (${voice.gender}, ${voice.accentLabel}) · Format: ${format} · Theme: ${theme} · Frame: ${frame} · 🎙️ ${voiceNote}`)
  return { outDir, score, files, eval: evalRes, spec: { ...brief, format, voice: voice.id, theme, frame, background } }
}

function execAsync(cmd, args, cwd) {
  return new Promise((res, rej) => {
    execFile(cmd, args, { cwd, timeout: 180000 }, (err, stdout, stderr) => {
      if (err) rej(new Error(stderr || stdout || err.message))
      else res(stdout)
    })
  })
}

export async function inspectRepoForSpec(repoDir, fallbackIdea = '') {
  const pkg = await readFile(join(repoDir, 'package.json'), 'utf8').then((s) => JSON.parse(s)).catch(() => null)
  const readme = await readFile(join(repoDir, 'README.md'), 'utf8').catch(() => '')
  const h1 = readme.match(/^#\s+(.+)$/m)?.[1]?.trim() || ''
  const name = pkg?.name || h1 || 'Project Demo'
  const desc = pkg?.description || ''
  const idea = fallbackIdea || (desc ? `${name}: ${desc.slice(0, 64)}` : `${name} Walkthrough`)
  let cmd = ''
  let url = ''
  if (pkg?.scripts?.dev) {
    cmd = `npm --prefix "${repoDir}" run dev`
    const isNext = Boolean(pkg.dependencies?.next || pkg.devDependencies?.next || /\bnext\b/i.test(pkg.scripts.dev))
    url = isNext ? 'http://localhost:3000' : 'http://localhost:5173'
  } else if (pkg?.scripts?.start) {
    cmd = `npm --prefix "${repoDir}" start`
    url = 'http://localhost:3000'
  }
  return { idea, cmd, url, cwd: repoDir }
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

  if (cmd === 'review') {
    if (!positional) { console.error('Usage: node cli.js review <output-dir>'); closeRl(); process.exit(1) }
    closeRl()
    const srv = await startReviewServer(resolve(positional))
    console.log(`🎬 Vidsmith Review Studio running at ${srv.url} (Ctrl+C to stop)`)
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
      if (cmdLine && await readFile(join(repoTmp, 'package.json'), 'utf8').catch(() => '')) {
        console.log('📥 Installing repo dependencies…')
        await execAsync('npm', ['install', '--silent'], repoTmp).catch(() => {})
      }
    }
    if (!url && !flags.repo) { console.error('Usage: node cli.js demo (--url http://localhost:5173 | --repo <github-url>) [--cmd "npm run dev"] [--mode launch|hackathon|tutorial|walkthrough] [--idea "..."] [--format 16:9] [--all-formats] [--out DIR]'); closeRl(); process.exit(1) }
    const demoMode = flags.mode || 'launch'
    const spec = {
      idea: detectedIdea || `Live demo of ${url}`,
      audience: flags.audience || 'developers and creators',
      platform: flags.platform || 'YouTube',
      format: flags.format || '16:9',
      lengthSec: Number(flags.length || flags.lengthSec) || 30,
      mode: demoMode,
      voice: flags.voice || 'auto',
      accent: flags.accent || 'in',
      gender: flags.gender || '',
      theme: flags.theme || 'editorial-light',
      frame: flags.frame || (demoMode === 'tutorial' ? 'none' : 'clean'),
      background: flags.background || flags.bg || 'solid',
      layout: flags.layout || ((demoMode === 'launch' || demoMode === 'hackathon') ? 'split' : 'default'),
      quality: flags.quality || '720p',
      fps: Number(flags.fps) || 30,
      tone: flags.tone || 'energetic and friendly',
      goal: flags.goal || 'Get more followers',
      captionStyle: flags.captionStyle || flags.captions || 'clean',
      music: flags.music || 'off',
      badge: flags.badge === 'true',
      emojis: flags.emojis === 'true',
      voiceover: flags.voiceover || 'auto',
      displayUrl: flags.repo || undefined,
      url,
      cmd: cmdLine,
      cwd,
    }
    closeRl()
    const outDir = resolve(flags.out || join('vidsmith-output', slugify(spec.idea)))
    try {
      await runFormats(spec, outDir, flags['all-formats'] === 'true')
    } finally {
      if (repoTmp) await rm(repoTmp, { recursive: true, force: true }).catch(() => {})
    }
    return
  }

  if (cmd === 'run') {
    if (!positional) { console.error('Usage: node cli.js run <spec.json> [--all-formats] [--out DIR]'); closeRl(); process.exit(1) }
    const spec = JSON.parse(await readFile(positional, 'utf8'))
    closeRl()
    const outDir = resolve(flags.out || join('vidsmith-output', slugify(spec.idea)))
    await runFormats(spec, outDir, flags['all-formats'] === 'true')
    return
  }

  console.log(`Vidsmith CLI engine (terminal-only, zero dashboard)

Usage:
  node cli.js create [--idea "..."] [--format portrait|landscape|square] [--accent in|us|uk] [--gender male|female] [--voice priya] [--theme editorial-light|clean-dark|warm-paper|forest-ink|slate-blue|none] [--frame clean|none|minimal|browser] [--bg solid|subtle-gradient|none] [--yes] [--out DIR]
  node cli.js demo --url http://localhost:5173 [--cmd "npm run dev"] [--idea "..."] [--format 16:9] [--accent in|us|uk] [--gender male|female] [--theme editorial-light] [--frame clean|none] [--out DIR]
  node cli.js run spec.json [--out DIR]
  node cli.js eval <output-dir>
  node cli.js voices

Spec JSON keys: idea, audience, platform, format, lengthSec, voice, accent,
gender, theme, customTheme, background, frame, captionStyle, music, badge,
emojis, photos, voiceover, url, cmd, steps, scenes.`)
  closeRl()
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => { console.error('\n❌', e.message || e); process.exit(1) })
}
