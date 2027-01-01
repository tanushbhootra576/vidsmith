import test from 'node:test'
import assert from 'node:assert/strict'
import { join, dirname } from 'node:path'
import { tmpdir } from 'node:os'
import { mkdtemp, readFile, writeFile, rm, mkdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import {
  buildChapters, buildSrt, createStoryboard, enrichScenesWithVisuals, fixScript, generateCreativeBrief, generateDirections, generateScript, generateStoryboardOptions, normalizeFormat, resolveQuality, resolveVoice, scoreScript, scoreStoryboardOption, slugify, snapDurationToBeat, validateStoryboard,
} from '../brain.js'
import { analyzeClipPcm, detectOfflineNeural, mp3Duration, normalizeSpokenText, parseVttCues, realignCueText, wavDuration } from '../voice.js'
import { auditContinuity, auditPace, evaluateOutput } from '../eval.js'
import { applyRenderFlags, inspectRepoForSpec, loadDataUri, parseArgs } from '../cli.js'
import { buildReviewHtml, startReviewServer } from '../review.js'
import { CAPTURE_HIDE_CSS, captureTerminalCommands, isRejectedScreenState, resolveDemoInputValue } from '../capture.js'
import { getCachedVoice, hashSceneKey, saveCachedVoice } from '../cache.js'
import { LOUDNORM_FILTER, MUSIC_STYLES, hasAudioStream, synthesizeMusicWav, synthesizeSfxEventsWav } from '../edit.js'
import { DIRECTIONS, resolveDirection } from '../direction.js'
import { MOTION_PRESETS, MOTION_PRESET_NAMES, MOTION_SYSTEM, computeRevealTimes, enforceTransitionCap } from '../motion.js'
import { ATMOSPHERE_LEVELS, FPS_OPTIONS, TRANSITION_STYLES, normalizeFps, normalizeHexColor } from '../render.js'
import { applyCritiqueFixes, cleanEmDashes, critiqueOutput, reviewAsStrictEditor, scoreReview } from '../critique.js'
import { GENE_POOLS, listVariants, resolveVariant, selectDesignVariant, VARIANT_COUNT } from '../genes.js'
import { emptyLedger, ideaMemory, loadLedger, outcomeScore, rankArms, recordOutcome, saveLedger, summarizeLedger } from '../learn.js'

test('resolveVoice selects Indian, US, and UK male/female voices', () => {
  const inMale = resolveVoice('auto', { accent: 'in', gender: 'male' })
  assert.equal(inMale.accent, 'in')
  assert.equal(inMale.gender, 'Male')
  assert.equal(inMale.edgeVoice, 'en-IN-PrabhatNeural')

  const inFemale = resolveVoice('auto', { accent: 'in', gender: 'female' })
  assert.equal(inFemale.accent, 'in')
  assert.equal(inFemale.gender, 'Female')
  assert.equal(inFemale.edgeVoice, 'en-IN-NeerjaExpressiveNeural')

  const custom = resolveVoice('en-GB-HollieNeural')
  assert.equal(custom.edgeVoice, 'en-GB-HollieNeural')
})

test('generateScript produces distinct, clean scenes across modes', () => {
  const base = { idea: 'AcmeAPI Demo', audience: 'developers', goal: 'Try it', lengthSec: 45, isDemo: true }
  for (const mode of ['launch', 'hackathon', 'tutorial', 'walkthrough']) {
    const scenes = generateScript({ ...base, mode })
    assert.ok(scenes.length >= 4, `Expected >=4 scenes for mode=${mode}`)
    for (const s of scenes) {
      assert.ok(s.text.trim().length > 0)
      assert.equal(s.text.includes('—'), false, 'Should not emit em-dashes')
    }
  }
})

test('scoreScript and fixScript strip fillers and score CTA', () => {
  const scenes = [
    { role: 'Hook', text: 'Basically um this tool actually works.' },
    { role: 'CTA', text: 'Clone the repo and try it today.' },
  ]
  const fixed = fixScript(scenes, { idea: 'CLI tool', audience: 'devs', goal: 'Try it' })
  assert.equal(/\bbasically\b|\bactually\b|\bum\b/i.test(fixed.scenes[0].text), false)
  const score = scoreScript(fixed.scenes)
  assert.equal(score.cta, 90)
  assert.ok(score.overall >= 70)
})

test('buildSrt honors explicit clip durations', () => {
  const scenes = [
    { role: 'Hook', text: 'One two three' },
    { role: 'CTA', text: 'Four five six' },
  ]
  const srt = buildSrt(scenes, 1, [2.0, 3.5])
  assert.match(srt, /00:00:00,000 --> 00:00:02,000/)
  assert.match(srt, /00:00:02,000 --> 00:00:05,500/)
})

test('normalizeFormat and slugify handle aliases safely', () => {
  assert.equal(normalizeFormat('landscape'), '16:9')
  assert.equal(normalizeFormat('shorts'), '9:16')
  assert.equal(normalizeFormat('square'), '1:1')
  assert.equal(slugify('Hello, World! 2026'), 'hello-world-2026')
})

test('voice helpers normalize text and measure WAV/MP3 buffers', () => {
  assert.equal(normalizeSpokenText('TheAcmeAPI — fast'), 'The Acme Api, fast')
  assert.equal(normalizeSpokenText('AcmeAPI rocks'), 'Acme Api rocks')

  const cues = realignCueText(
    [
      { start: 0.05, end: 2.5, text: 'Free, Mit licensed, and built in the open.' },
      { start: 2.5, end: 6.2, text: 'Star Vidsmith on Git Hub, and make your next video in one command.' },
    ],
    'Free, MIT licensed, and built in the open. Star Vidsmith on GitHub, and make your next video in one command.',
  )
  assert.equal(cues[0].text, 'Free, MIT licensed, and built in the open.')
  assert.equal(cues[1].text, 'Star Vidsmith on GitHub, and make your next video in one command.')
  assert.equal(cues[1].start, 2.5)

  assert.equal(wavDuration(Buffer.alloc(10)), 0)
  const wav = Buffer.alloc(44 + 32000)
  wav.write('RIFF', 0, 'ascii')
  wav.writeUInt32LE(32000, 28) // 32000 bytes/sec -> 1.0s
  assert.equal(wavDuration(wav), 1)

  assert.equal(mp3Duration(Buffer.alloc(0)), 0)
  // Valid MPEG-1 Layer 3 frame header: 0xFF 0xFB (sync + MPEG1 + Layer3 + no CRC), 0x50 (64kbps, 44100Hz)
  const frameLen = Math.floor((1152 / 8 * 64000) / 44100)
  const mp3 = Buffer.alloc(frameLen)
  mp3[0] = 0xff
  mp3[1] = 0xfb
  mp3[2] = 0x50
  mp3[3] = 0x00
  const dur = mp3Duration(mp3)
  assert.ok(Math.abs(dur - 1152 / 44100) < 0.001)
})

test('analyzeClipPcm finds speech bounds and long internal pauses in PCM', () => {
  const sr = 24000
  const tone = (sec) => {
    const n = Math.round(sr * sec)
    const b = Buffer.alloc(n * 2)
    for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(Math.sin((2 * Math.PI * 220 * i) / sr) * 8000), i * 2)
    return b
  }
  const silence = (sec) => Buffer.alloc(Math.round(sr * sec) * 2)
  const pcm = Buffer.concat([tone(0.5), silence(1.0), tone(0.5), silence(0.7), tone(0.3)])
  const info = analyzeClipPcm(pcm, sr)
  assert.ok(info)
  assert.equal(info.gaps.length, 2)
  assert.ok(Math.abs(info.gaps[0].start - 0.5) < 0.03)
  assert.ok(Math.abs(info.gaps[0].end - 1.5) < 0.03)
  assert.ok(Math.abs(info.start) < 0.05)
  assert.ok(Math.abs(info.end - 3.0) < 0.1)
  assert.equal(analyzeClipPcm(Buffer.alloc(0), sr), null)
})

test('evaluateOutput fails cleanly when output directory is missing', async () => {
  const missing = join(tmpdir(), `vidsmith-missing-${Date.now()}`)
  const res = await evaluateOutput(missing)
  assert.equal(res.passed, false)
  assert.equal(res.checks[0].name, 'project.json')
  assert.equal(res.checks[0].status, 'FAIL')
})

test('parseArgs handles boolean flags, values, and positional args', () => {
  const res = parseArgs(['--yes', 'spec.json', '--mode', 'hackathon', '--layout', 'split', '--badge', '--out', 'out-dir'])
  assert.equal(res.positional, 'spec.json')
  assert.equal(res.flags.yes, 'true')
  assert.equal(res.flags.badge, 'true')
  assert.equal(res.flags.mode, 'hackathon')
  assert.equal(res.flags.layout, 'split')
  assert.equal(res.flags.out, 'out-dir')
})

test('resolveQuality and buildChapters format 1080p and YouTube timestamps', () => {
  assert.equal(resolveQuality('1080p'), '1080p')
  assert.equal(resolveQuality('anything'), '720p')
  const chapters = buildChapters([
    { role: 'Hook', headline: 'Intro', text: 'One two' },
    { role: 'Point', headline: 'Live Demo', text: 'Three four' },
  ], 1, [4.0, 8.0])
  assert.equal(chapters, '00:00 Intro\n00:04 Live Demo')
})

test('loadDataUri handles missing and valid asset files', async () => {
  assert.equal(await loadDataUri(''), null)
  assert.equal(await loadDataUri(join(tmpdir(), 'nonexistent-logo.png')), null)
  const tmpPng = join(tmpdir(), `vidsmith-test-${Date.now()}.png`)
  await writeFile(tmpPng, Buffer.from([137, 80, 78, 71]))
  try {
    const asset = await loadDataUri(tmpPng)
    assert.equal(asset.mime, 'image/png')
    assert.match(asset.dataUrl, /^data:image\/png;base64,/)
  } finally {
    await rm(tmpPng, { force: true })
  }
})

test('edit.js defines -14 LUFS loudnorm filter and handles missing audio file', async () => {
  assert.equal(LOUDNORM_FILTER, 'loudnorm=I=-14:TP=-1:LRA=11')
  assert.equal(await hasAudioStream(join(tmpdir(), 'missing-video.mp4')), false)
})

test('auditPace flags slow scenes over 12 seconds', () => {
  const fast = [{ text: 'Short punchy scene.' }]
  assert.deepEqual(auditPace(fast), [])
  const slow = [{ text: new Array(35).fill('word').join(' ') }]
  assert.equal(auditPace(slow).length, 1)
})

test('snapDurationToBeat aligns durations to musical bar beats', () => {
  // At 120 BPM, 2 beats = 1.0s
  assert.equal(snapDurationToBeat(2.3, 120, 2), 3)
  // At 60 BPM, 2 beats = 2.0s
  assert.equal(snapDurationToBeat(2.1, 60, 2), 4)
})

test('auditContinuity flags flash/empty boundary scenes', () => {
  assert.deepEqual(auditContinuity([{ text: 'Clear opening line here.' }, { text: 'Next scene continues smoothly.' }]), [])
  assert.equal(auditContinuity([{ text: 'Hi' }]).length, 1)
})

test('generateDirections returns 3 distinct creative video directions', () => {
  const dirs = generateDirections({ idea: 'TheAcmeAPI' })
  assert.equal(dirs.length, 3)
  assert.equal(new Set(dirs.map((d) => d.mode)).size, 3)
  assert.ok(dirs.every((d) => d.hook && d.outline && d.transition))
})

test('resolveDirection maps ideas to distinct, complete and reproducible identities', () => {
  const ids = new Set(DIRECTIONS.map((d) => d.id))
  assert.equal(ids.size, 10)
  for (const d of DIRECTIONS) {
    for (const field of ['theme', 'voice', 'captionStyle', 'frame', 'background', 'layout', 'music', 'bpm', 'transition', 'cardStyle', 'decoration', 'displayFont', 'bodyFont', 'monoFont']) {
      assert.ok(d[field] !== undefined && d[field] !== '', `${d.id} missing ${field}`)
    }
  }

  const ideas = [
    'inktrap — Linux kernel-level secret leak firewall and static scanner',
    'Vidsmith — make video like you ship code',
    '5 morning habits that make you productive',
    'AcmeAPI Demo',
    'My App — Hackathon Live Demo',
    'Neon arcade rhythm game for phones',
    'Botanical skincare routine for dry winters',
    'Open-source database query planner in Rust',
  ]
  const picks = ideas.map((idea) => resolveDirection('auto', { idea }))
  for (let i = 0; i < ideas.length; i++) {
    const again = resolveDirection('auto', { idea: ideas[i] })
    assert.equal(again.id, picks[i].id)
    assert.equal(again.seed, picks[i].seed)
  }
  assert.ok(new Set(picks.map((d) => d.id)).size >= 4, 'Sample ideas should spread across directions')
  assert.ok(new Set(picks.map((d) => d.music)).size >= 2, 'Sample ideas should vary music style')
  assert.ok(new Set(picks.map((d) => d.theme)).size >= 3, 'Sample ideas should vary themes')

  const forced = resolveDirection('midnight-terminal', { idea: 'anything at all' })
  assert.equal(forced.id, 'midnight-terminal')
  assert.equal(forced.music, 'chiptune')
  assert.equal(resolveDirection('mono-noir', { idea: 'anything at all' }).id, 'mono-noir')

  const r1 = resolveDirection('random', { seed: '42' })
  const r2 = resolveDirection('random', { seed: '42' })
  assert.equal(r1.id, r2.id)
  assert.equal(r1.seed, r2.seed)
  assert.notEqual(resolveDirection('auto', { idea: 'same idea', seed: '1' }).seed, resolveDirection('auto', { idea: 'same idea', seed: '2' }).seed)
  assert.ok(ids.has(resolveDirection('not-a-real-vibe', { idea: 'fallback' }).id))
})

test('synthesizeMusicWav produces distinct seeded beds per music style', () => {
  assert.deepEqual(MUSIC_STYLES, ['off', 'ambient', 'beat', 'lofi', 'pulse', 'cinematic', 'chiptune', 'uplift', 'synthwave', 'acoustic'])
  assert.equal(synthesizeMusicWav({ music: 'off', durationSec: 3 }), null)
  const seen = new Set()
  for (const style of MUSIC_STYLES.filter((s) => s !== 'off')) {
    const buf = synthesizeMusicWav({ music: style, bpm: 110, durationSec: 3, sceneOffsets: [0, 1.5], seed: 12345 })
    assert.ok(Buffer.isBuffer(buf) && buf.length > 1000, `${style} should return a WAV buffer`)
    assert.equal(buf.subarray(0, 4).toString('ascii'), 'RIFF')
    const again = synthesizeMusicWav({ music: style, bpm: 110, durationSec: 3, sceneOffsets: [0, 1.5], seed: 12345 })
    assert.ok(buf.equals(again), `${style} should be deterministic for the same seed`)
    seen.add(buf.toString('base64').slice(0, 1024))
  }
  assert.equal(seen.size, MUSIC_STYLES.length - 1, 'Every music style should sound distinct')
  const a = synthesizeMusicWav({ music: 'lofi', bpm: 84, durationSec: 3, seed: 1 })
  const b = synthesizeMusicWav({ music: 'lofi', bpm: 84, durationSec: 3, seed: 2 })
  assert.equal(a.equals(b), false, 'Different seeds should vary the same style')
})

test('parseVttCues parses WebVTT timestamps and buildSrt uses exact cues', () => {
  const vtt = 'WEBVTT\n\n00:00:00.100 --> 00:00:01.250\nHello world\n\n00:00:01.250 --> 00:00:02.400\nfrom Vidsmith'
  const cues = parseVttCues(vtt)
  assert.equal(cues.length, 2)
  assert.equal(cues[0].text, 'Hello world')
  assert.equal(cues[1].start, 1.25)

  const srt = buildSrt([{ text: 'Hello world from Vidsmith' }], 1, [2.5], [{ cues }])
  assert.match(srt, /00:00:00,100 --> 00:00:01,250\nHello world/)
  assert.match(srt, /00:00:01,250 --> 00:00:02,400\nfrom Vidsmith/)
})

test('detectOfflineNeural probes safely without throwing', async () => {
  const res = await detectOfflineNeural()
  assert.ok(res === null || (typeof res.kind === 'string' && typeof res.cmd === 'string'))
})

test('captureTerminalCommands executes real commands and captures stdout', async () => {
  const lines = await captureTerminalCommands(['node -e "console.log(\'vidsmith-live-ok\')"'])
  assert.equal(lines[0].kind, 'cmd')
  assert.equal(lines[1].kind, 'out')
  assert.equal(lines[1].text, 'vidsmith-live-ok')
})

test('cache.js hashes scene keys and round-trips cached voice clips', async () => {
  const k1 = hashSceneKey({ spoken: 'Hello', voice: 'aarav' })
  const k2 = hashSceneKey({ spoken: 'Hello', voice: 'aarav' })
  const k3 = hashSceneKey({ spoken: 'Changed', voice: 'aarav' })
  assert.equal(k1, k2)
  assert.notEqual(k1, k3)

  const dir = join(tmpdir(), `vidsmith-cache-test-${Date.now()}`)
  const payload = Buffer.from([1, 2, 3, 4])
  await saveCachedVoice(dir, k1, { buf: payload, mime: 'audio/mpeg', ext: 'mp3', cues: [{ start: 0, end: 1, text: 'Hello' }] })
  const hit = await getCachedVoice(dir, k1)
  assert.deepEqual(hit.buf, payload)
  assert.equal(hit.cues[0].text, 'Hello')
  await rm(dir, { recursive: true, force: true })
})

test('inspectRepoForSpec detects Vite/Next dev script and metadata', async () => {
  const dir = join(tmpdir(), `vidsmith-repo-inspect-${Date.now()}`)
  await mkdir(dir, { recursive: true })
  try {
    await writeFile(join(dir, 'package.json'), JSON.stringify({
      name: 'awesome-app',
      description: 'Fast AI search',
      scripts: { dev: 'next dev' },
      dependencies: { next: '15.0.0' },
    }))
    const info = await inspectRepoForSpec(dir)
    assert.equal(info.idea, 'awesome-app: Fast AI search')
    assert.equal(info.url, 'http://localhost:3000')
    assert.match(info.cmd, /run dev/)
    const parsed = parseArgs(['--all-formats', '--repo', 'https://github.com/a/b'])
    assert.equal(parsed.flags['all-formats'], 'true')
    assert.equal(parsed.flags.repo, 'https://github.com/a/b')
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('buildReviewHtml renders timeline editor for project scenes', () => {
  const html = buildReviewHtml({ spec: { idea: 'Demo Review' }, scenes: [{ role: 'Hook', text: 'First scene line' }] }, 'video.mp4')
  assert.match(html, /Demo Review/)
  assert.match(html, /src="video\.mp4"/)
  assert.match(html, /Save review-spec\.json/)
})

test('enrichScenesWithVisuals assigns distinct visualTypes and topic-derived diagram nodes', () => {
  const scenes = generateScript({ idea: 'inktrap: Rust kernel secret leak blocker', audience: 'developers', lengthSec: 30 })
  assert.ok(scenes.length >= 3)
  const types = new Set(scenes.map((s) => s.visualType))
  assert.ok(types.size >= 3)
  const diag = enrichScenesWithVisuals(
    [{ role: 'Point', visualType: 'diagram', text: 'inktrap inks any process touching secrets and traps outbound kernel leaks.' }],
    { idea: 'inktrap', isDemo: true },
  )[0]
  assert.equal(diag.nodes.length, 4)
  assert.ok(!diag.nodes.includes('Vector DB'))
})

test('enrichScenesWithVisuals keeps short on-screen headlines semantically complete', () => {
  const brief = { idea: 'Morning focus ritual for deep work', isDemo: true }
  const pick = (role, text) => enrichScenesWithVisuals([{ role, text }], brief)[0].onScreenText
  assert.equal(pick('Hook', 'Why juggle five tools for Morning focus.'), 'Why juggle five tools for Morning focus')
  assert.equal(pick('Point', 'Focus on one repeatable step for Morning focus ritual for deep work.'), 'Focus on one repeatable step')
  assert.equal(pick('CTA', 'Follow for the next walkthrough, or try it in your own repo today.'), 'Follow for the next walkthrough')
})

test('createStoryboard outputs editable schema and validateStoryboard rejects placeholders and missing evidence', () => {
  const scenes = generateScript({ idea: 'Vidsmith video engine', audience: 'developers', lengthSec: 30 })
  const sb = createStoryboard({ idea: 'Vidsmith video engine', mode: 'launch' }, scenes, { format: '16:9' })
  assert.equal(sb.scenes.length, scenes.length)
  for (const s of sb.scenes) {
    assert.ok(s.goal && s.shot && s.evidence && s.onScreenText && s.narration && s.camera && s.transition && s.duration > 0)
  }
  const ok = validateStoryboard(sb)
  assert.equal(ok.valid, true)

  const badEv = { ...sb, scenes: [{ ...sb.scenes[0], evidence: null }] }
  assert.equal(validateStoryboard(badEv).valid, false)

  const badPlaceholder = { ...sb, scenes: [{ ...sb.scenes[0], nodes: ['Client', 'API', 'Vector DB', 'LLM'] }] }
  assert.equal(validateStoryboard(badPlaceholder).valid, false)
})

test('video types in engine/types/ produce distinct structures, pacing, and input checks', async () => {
  const { VIDEO_TYPES, validateTypeInputs } = await import('../types/index.js')
  const ids = Object.keys(VIDEO_TYPES)
  assert.deepEqual(ids.sort(), ['feature', 'hackathon', 'launch', 'short', 'tutorial', 'walkthrough', 'webpage'])

  const launch = generateScript({ idea: 'Vidsmith', mode: 'launch', lengthSec: 35 })
  const feature = generateScript({ idea: 'Vidsmith', mode: 'feature', lengthSec: 30 })
  const hackathon = generateScript({ idea: 'Vidsmith', mode: 'hackathon', lengthSec: 120 })
  const walkthrough = generateScript({ idea: 'Vidsmith', mode: 'walkthrough', lengthSec: 90 })
  const tutorial = generateScript({ idea: 'Vidsmith', mode: 'tutorial', lengthSec: 90, commands: ['npm test', 'npm run build'] })
  const short = generateScript({ idea: 'Vidsmith', mode: 'short', lengthSec: 22 })

  assert.ok(launch.length >= 5)
  assert.equal(feature.length, 3)
  assert.ok(hackathon.filter((s) => s.role === 'Demo').reduce((n, s) => n + s.duration, 0) >= 60)
  assert.ok(walkthrough.every((s) => Boolean(s.step)))
  assert.ok(tutorial.some((s) => s.shot === 'terminal'))
  assert.ok(short.length >= 3)

  assert.equal(validateTypeInputs('hackathon', { idea: 'App', requireProduct: true }).ok, false)
  assert.equal(validateTypeInputs('hackathon', { idea: 'App', url: 'http://localhost:5173', requireProduct: true }).ok, true)
})

test('Phase 4 voice pronunciation dictionary and phrase-based captions never end on a/the/on', async () => {
  const { chunkText } = await import('../brain.js')
  const spoken = normalizeSpokenText('Run npm test on CLI for 1080p JSON at https://vidsmith.dev')
  assert.match(spoken, /N P M/i)
  assert.match(spoken, /C L I/i)
  assert.match(spoken, /1080 p/i)
  assert.match(spoken, /jay-son/i)
  assert.ok(!/https?:\/\//i.test(spoken))

  const chunks = chunkText('Watch the app render a clean frame on the screen today.', 3)
  assert.ok(chunks.length >= 2)
  for (let i = 0; i < chunks.length - 1; i++) {
    const last = chunks[i].split(/\s+/).pop().toLowerCase().replace(/[^a-z]/g, '')
    assert.ok(!['a', 'an', 'the', 'on'].includes(last), `Chunk "${chunks[i]}" ended on weak word "${last}"`)
  }
})

test('Phase 5 eval.js fails on placeholder text, repeated shots, missing evidence, and low product ratio', async () => {
  const dir = join(tmpdir(), `vidsmith-eval-gate-${Date.now()}`)
  await mkdir(dir, { recursive: true })
  try {
    await writeFile(join(dir, 'project.json'), JSON.stringify({
      spec: { mode: 'launch', url: 'http://localhost:5173', format: '16:9', quality: '720p', voiceover: 'off', music: 'off' },
      scenes: [],
    }))
    await writeFile(join(dir, 'storyboard.json'), JSON.stringify({
      mode: 'launch',
      scenes: [
        { id: '1', shot: 'kinetic-headline', onScreenText: 'Vector DB', narration: 'Vector DB placeholder', evidence: null, duration: 5 },
        { id: '2', shot: 'kinetic-headline', onScreenText: 'Second', narration: 'Second scene', evidence: { kind: 'user-input', source: 'idea' }, duration: 5 },
      ],
    }))
    const res = await evaluateOutput(dir)
    const byName = Object.fromEntries(res.checks.map((c) => [c.name, c]))
    assert.equal(byName['storyboard-placeholder-text'].status, 'FAIL')
    assert.equal(byName['storyboard-evidence'].status, 'FAIL')
    assert.equal(byName['storyboard-repeated-shots'].status, 'FAIL')
    assert.equal(byName['product-footage-ratio'].status, 'FAIL')
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('skill and release engine copies stay synchronized with source', async () => {
  const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
  const skillMain = await readFile(join(root, 'skill', 'vidsmith-video', 'SKILL.md'), 'utf8')
  const skillOpenCode = await readFile(join(root, '.opencode', 'skills', 'vidsmith-video', 'SKILL.md'), 'utf8')
  const skillRelease = await readFile(join(root, 'release', 'vidsmith-skill-engine', 'skill', 'vidsmith-video', 'SKILL.md'), 'utf8')
  assert.equal(skillOpenCode, skillMain)
  assert.equal(skillRelease, skillMain)

  const engineFiles = ['cli.js', 'brain.js', 'direction.js', 'cache.js', 'capture.js', 'voice.js', 'voice.ps1', 'render.js', 'review.js', 'edit.js', 'eval.js', 'motion.js', 'critique.js', 'page.js', 'learn.js', 'genes.js', 'package.json']
  for (const file of engineFiles) {
    const src = await readFile(join(root, 'engine', file), 'utf8')
    const rel = await readFile(join(root, 'release', 'vidsmith-skill-engine', 'engine', file), 'utf8')
    assert.equal(rel, src, `release/vidsmith-skill-engine/engine/${file} is out of sync with engine/${file}`)
  }
  for (const file of ['feature.js', 'hackathon.js', 'index.js', 'launch.js', 'short.js', 'tutorial.js', 'walkthrough.js', 'webpage.js']) {
    const src = await readFile(join(root, 'engine', 'types', file), 'utf8')
    const rel = await readFile(join(root, 'release', 'vidsmith-skill-engine', 'engine', 'types', file), 'utf8')
    assert.equal(rel, src, `release/vidsmith-skill-engine/engine/types/${file} is out of sync with engine/types/${file}`)
  }
})

test('Creative brief cites sources and generates 3 distinct scored storyboard options', () => {
  const cb = generateCreativeBrief(
    { idea: 'Vidsmith Studio', audience: 'developers', url: 'http://localhost:4173' },
    { description: 'Programmable video studio', pkgPath: 'package.json', readmePath: 'README.md' },
  )
  assert.ok(cb.audience.source && cb.pain.source && cb.promise.source && cb.proof.source)
  const res = generateStoryboardOptions({ idea: 'Vidsmith Studio', mode: 'launch', isDemo: true }, cb)
  assert.equal(res.hooks.length, 3)
  assert.equal(res.options.length, 3)
  assert.equal(new Set(res.options.map((o) => o.structure)).size, 3)
  for (const opt of res.options) {
    const sc = scoreStoryboardOption(opt.storyboard, cb)
    assert.ok(sc.clarity > 0 && sc.proof > 0 && sc.first3s > 0 && sc.overall > 0)
  }
})

test('capture.js helpers hide overlays, supply realistic demo data, and reject bad screens', () => {
  assert.match(CAPTURE_HIDE_CSS, /scrollbar-width:\s*none/i)
  assert.match(CAPTURE_HIDE_CSS, /vite-error-overlay/i)
  assert.match(resolveDemoInputValue('test', 'email'), /@/)
  assert.equal(isRejectedScreenState({ text: '', hasVisualContent: false }).rejected, true)
  assert.equal(isRejectedScreenState({ text: '404 Page Not Found', hasVisualContent: true }).rejected, true)
  assert.equal(isRejectedScreenState({ text: 'Loading...', isLoadingOnly: true }).rejected, true)
  assert.equal(isRejectedScreenState({ text: 'Welcome to Vidsmith Studio dashboard', hasVisualContent: true }).rejected, false)
})

test('motion presets, fps/fps normalization, accent colors, and style helpers validate inputs', () => {
  assert.ok(MOTION_PRESET_NAMES.length >= 6)
  for (const name of MOTION_PRESET_NAMES) {
    const p = MOTION_PRESETS[name]
    assert.ok(p, `${name} preset exists`)
    assert.equal(typeof p.energy, 'number')
    assert.equal(typeof p.pace, 'number')
    assert.equal(typeof p.pulse, 'number')
    assert.equal(typeof p.camera, 'boolean')
  }
  assert.equal(MOTION_PRESETS.off.camera, false)
  assert.equal(MOTION_PRESETS.off.energy, 0)
  assert.equal(MOTION_SYSTEM.presets, MOTION_PRESETS)
  assert.ok(MOTION_SYSTEM.version >= 3)
  assert.ok(MOTION_SYSTEM.camera.pulseAttack > 0)

  assert.deepEqual(FPS_OPTIONS, [24, 25, 30, 48, 50, 60])
  assert.equal(normalizeFps(60), 60)
  assert.equal(normalizeFps('24'), 24)
  assert.equal(normalizeFps('nope', 30), 30)
  assert.equal(normalizeFps(120, 30), 30)
  assert.equal(normalizeHexColor('#AbC'), '#aabbcc')
  assert.equal(normalizeHexColor('ff5a2a'), '#ff5a2a')
  assert.equal(normalizeHexColor('red'), '')
  assert.deepEqual(ATMOSPHERE_LEVELS, ['off', 'subtle', 'strong'])
  for (const t of ['slide-up', 'curtain', 'stripe-wipe', 'halftone', 'iris']) assert.ok(TRANSITION_STYLES.includes(t))

  const { flags } = parseArgs([
    '--fps', '60', '--motion', 'hype', '--transition', 'curtain', '--color', '#ff5500',
    '--grain', 'strong', '--vignette', 'off', '--no-particles', '--no-sfx',
    '--watermark', 'ACME', '--musicVolume', '0.3', '--sfxVolume', '0.5',
  ])
  assert.equal(flags.fps, '60')
  assert.equal(flags.motion, 'hype')
  assert.equal(flags.transition, 'curtain')
  assert.equal(flags.color, '#ff5500')
  assert.equal(flags['no-particles'], 'true')
  assert.equal(flags['no-sfx'], 'true')
  const spec = applyRenderFlags({}, flags)
  assert.equal(spec.fps, 60)
  assert.equal(spec.motion, 'hype')
  assert.equal(spec.transition, 'curtain')
  assert.equal(spec.accentColor, '#ff5500')
  assert.equal(spec.grain, 'strong')
  assert.equal(spec.vignette, 'off')
  assert.equal(spec.particles, false)
  assert.equal(spec.sfx, false)
  assert.equal(spec.watermark, 'ACME')
  assert.equal(spec.musicVolume, 0.3)
  assert.equal(spec.sfxVolume, 0.5)
})

test('motion.js enforces <= 2 transitions, beat reveals, and edit.js synthesizes quiet SFX', () => {
  assert.ok(MOTION_SYSTEM.easings.enter && MOTION_SYSTEM.durations.enter > 0 && MOTION_SYSTEM.stagger.bullet > 0)
  const capped = enforceTransitionCap([
    { transition: 'fade' },
    { transition: 'pan-slide' },
    { transition: 'halftone' },
    { transition: 'zoom-morph' },
  ], 2)
  const unique = new Set(capped.map((s) => s.transition).filter((t) => t && t !== 'none'))
  assert.ok(unique.size <= 2)

  const reveals = computeRevealTimes({ sceneStart: 0, sceneDur: 6, count: 3, bpm: 120, cues: [{ start: 1.2 }] })
  assert.equal(reveals.length, 3)

  const sfx = synthesizeSfxEventsWav({ durationSec: 5, clicks: [1.1], reveals: [2.0], ctaTime: 4.0 })
  assert.ok(Buffer.isBuffer(sfx) && sfx.length > 44)
  assert.equal(sfx.slice(0, 4).toString('ascii'), 'RIFF')
})

test('critique.js does not pass solely on technical checks and applies timestamped fixes', () => {
  const sb = {
    mode: 'launch',
    scenes: [
      { role: 'Hook', shot: 'title-card', onScreenText: 'This is a way too long opening headline for a fast video hook', narration: 'One two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen', duration: 6 },
      { role: 'Demo', shot: 'full-bleed-ui', onScreenText: 'Live UI', narration: 'Watch it run.', duration: 4 },
      { role: 'Point', shot: 'full-bleed-ui', onScreenText: 'Repeated shot', narration: 'Another point here.', duration: 4 },
    ],
  }
  const report = reviewAsStrictEditor({
    storyboard: sb,
    project: { spec: { mode: 'launch', url: 'http://localhost:4173' } },
    samples: [{ second: 0, size: 50000 }, { second: 1, size: 500 }],
    techEval: { passed: true, checks: [] },
  })
  assert.equal(report.technicalPassed, true)
  assert.equal(report.passed, false)
  assert.ok(report.problems.some((p) => p.timestamp === '00:01'))
  const { storyboard: fixedSb, applied } = applyCritiqueFixes(sb, report.problems)
  assert.ok(applied.length > 0)
  assert.notEqual(fixedSb.scenes[0].shot, 'title-card')
})

test('review.js supports reorder, delete, shot swap, clip upload, and single-scene regenerate', async () => {
  const tmpDir = join(tmpdir(), `vidsmith-rev-${Date.now()}`)
  await mkdir(join(tmpDir, 'voice'), { recursive: true })
  const proj = {
    spec: { idea: 'Demo', voice: 'priya', voiceover: 'off' },
    scenes: [
      { id: 's1', role: 'Hook', shot: 'full-bleed-ui', text: 'First scene', onScreenText: 'First' },
      { id: 's2', role: 'CTA', shot: 'split', text: 'Second scene', onScreenText: 'Second' },
    ],
    timings: [{ start: 0, duration: 3 }, { start: 3, duration: 3 }],
  }
  await writeFile(join(tmpDir, 'project.json'), JSON.stringify(proj, null, 2))
  const html = buildReviewHtml(proj)
  assert.match(html, /Move up|↑/)
  assert.match(html, /Delete/)
  assert.match(html, /Regenerate scene & voice/)
  assert.match(html, /Shot: /)

  const srv = await startReviewServer(tmpDir, 0)
  try {
    const upRes = await fetch(`${srv.url}/api/scene/0/clip`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ filename: 'my-clip.mp4', dataBase64: Buffer.from('fake-mp4').toString('base64') }),
    })
    assert.equal(upRes.status, 200)
    const upJson = await upRes.json()
    assert.equal(upJson.ok, true)

    const regRes = await fetch(`${srv.url}/api/scene/1/regenerate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ scene: { text: 'Updated second scene', shot: 'device-frame' } }),
    })
    assert.equal(regRes.status, 200)
    const updatedProj = JSON.parse(await readFile(join(tmpDir, 'project.json'), 'utf8'))
    assert.equal(updatedProj.scenes[1].text, 'Updated second scene')
    assert.equal(updatedProj.scenes[1].shot, 'device-frame')
  } finally {
    srv.close()
    await rm(tmpDir, { recursive: true, force: true })
  }
})

test('critique.js detects static hold from 1fps samples and creativeBrief extracts README pain', () => {
  const cb = generateCreativeBrief({ idea: 'Vidsmith' }, {
    repoName: 'vidsmith',
    description: 'Turn any repo into a video',
    pkgPath: 'package.json',
    readmePath: 'README.md',
    readmeText: '# Vidsmith\n\n## Why Vidsmith\nMaking a demo video usually means recording 14 takes and hand-timing subtitles.\n',
    scripts: { test: 'node --test', build: 'vite build' },
  })
  assert.match(cb.pain.text, /14 takes/)
  assert.equal(cb.pain.source, 'README.md#Why')
  assert.match(cb.proof.text, /test, build/)

  const rev = reviewAsStrictEditor({
    storyboard: {
      mode: 'launch',
      scenes: [
        { role: 'Hook', shot: 'full-bleed-ui', narration: 'Open fast on the app.', onScreenText: 'Open fast', duration: 4 },
        { role: 'CTA', shot: 'split', narration: 'Try it today.', onScreenText: 'Try it', duration: 4 },
      ],
    },
    project: { spec: { url: 'http://localhost:4173', mode: 'launch' } },
    samples: [
      { second: 0, size: 50000 },
      { second: 1, size: 50020 },
      { second: 2, size: 50010 },
      { second: 3, size: 50030 },
      { second: 4, size: 50015 },
      { second: 5, size: 92000 },
    ],
    techEval: { passed: true, checks: [] },
  })
  assert.equal(rev.passed, false)
  assert.ok(rev.problems.some((p) => /near-static visual hold/i.test(p.problem)))
})

test('webpage pipeline: theme contrast, landing page HTML, page storyboard, and page-shot preservation', async () => {
  const {
    buildLandingContent, buildPageStoryboard, buildThemeFromColors, classifySection,
    contrastRatio, extractPageBrand, narrationForSection, pageViewport, parseCssColor, renderLandingHtml,
  } = await import('../page.js')

  const vp = pageViewport('9:16', '720p')
  assert.deepEqual([vp.width, vp.height, vp.vw, vp.vh], [720, 1280, 405, 720])
  assert.ok(vp.dsf >= 1.5)
  const wide = pageViewport('16:9', '1080p')
  assert.deepEqual([wide.width, wide.height, wide.vw, wide.vh], [1920, 1080, 1280, 720])

  const theme = buildThemeFromColors({ bg: '#0b0d12', fg: '#f5f2ea', accent: '#ff5a2a' })
  assert.equal(theme.bg, '#0b0d12')
  assert.equal(theme.fg, '#f5f2ea')
  assert.equal(theme.accent, '#ff5a2a')
  assert.ok(contrastRatio(theme.bg, theme.fg) >= 4.5)
  const fixedTheme = buildThemeFromColors({ bg: '#ffffff', fg: '#fafafa', accent: '#ffffff' })
  assert.ok(contrastRatio(fixedTheme.bg, fixedTheme.fg) >= 4.2)
  assert.notEqual(fixedTheme.accent, '#ffffff')
  assert.equal(parseCssColor('rgb(255, 90, 42)').r, 255)
  assert.equal(parseCssColor('#fff').g, 255)

  const brand = extractPageBrand({
    title: 'Nimbus — analytics that ship themselves',
    description: 'Programmable video studio',
    bodyColor: 'rgb(20, 20, 24)',
    bodyBg: 'rgb(245, 242, 234)',
    samples: [{ type: 'button', bg: 'rgb(255, 90, 42)', area: 4200 }],
  })
  assert.equal(brand.brandName, 'Nimbus')
  assert.equal(brand.theme.accent, '#ff5a2a')

  assert.equal(classifySection({ hasH1: true, heading: 'Analytics that ship themselves', paragraphs: ['Meet Nimbus'], buttons: ['Get started'] }, 0, 4), 'hero')
  assert.equal(classifySection({ heading: 'Ready?', paragraphs: ['Start'], buttons: ['Get started'] }, 3, 4), 'cta')

  const narration = narrationForSection(
    { heading: 'Less busywork', bullets: ['One place for the flow', 'No copy-paste between tools'] },
    { index: 1, total: 4, brand: 'Nimbus', kind: 'feature' },
  )
  assert.match(narration, /Less busywork/)
  assert.ok(narration.split(/\s+/).length <= 25)

  const direction = resolveDirection('brutal-poster', { idea: 'Nimbus', seed: '1' })
  const content = buildLandingContent({
    spec: { idea: 'Nimbus — analytics that ship themselves', audience: 'ops teams', mode: 'webpage', lengthSec: 24 },
    direction,
  })
  const html = renderLandingHtml({ content, theme, direction, spec: {} })
  assert.match(html, /<section class="hero"/)
  assert.match(html, /Nimbus/)
  assert.doesNotMatch(html, /undefined|\[object Object\]/)

  const longIdea = buildLandingContent({
    spec: { idea: 'Nimbus analytics that ship themselves', mode: 'webpage', lengthSec: 24 },
    direction,
  })
  assert.equal(longIdea.brand, 'Nimbus analytics')
  const longHtml = renderLandingHtml({ content: longIdea, theme, direction, spec: {} })
  assert.match(longHtml, /<span class="brand-mark">N<\/span>Nimbus analytics/)
  assert.doesNotMatch(longHtml, /vidsmith/i)

  const pageInfo = {
    brandName: 'Nimbus',
    title: 'Nimbus — analytics that ship themselves',
    sourceUrl: 'https://nimbus.example',
    sections: [
      { id: 'hero', hasH1: true, heading: 'Analytics that ship themselves', paragraphs: ['Meet Nimbus, the workspace built to ship the whole flow.'], buttons: ['Get started'], pxWidth: 1280, pxHeight: 720, imagePath: 'shots/01.png' },
      { id: 'features', heading: 'Less busywork, more output', bullets: ['One place for the flow', 'No copy-paste between tools'], pxWidth: 1280, pxHeight: 1500, imagePath: 'shots/02.png' },
      { id: 'proof', heading: 'Nimbus in three lines', cells: [{ label: '01', value: 'Less busywork' }, { label: '02', value: 'Meet Nimbus' }], pxWidth: 1280, pxHeight: 720, imagePath: 'shots/03.png' },
      { id: 'cta', heading: 'Try Nimbus today', paragraphs: ['Start with one run.'], buttons: ['Get started'], pxWidth: 1280, pxHeight: 720, imagePath: 'shots/04.png' },
    ],
  }
  const scenes = buildPageStoryboard(pageInfo, { idea: 'Nimbus', lengthSec: 24 }, { format: '16:9', quality: '720p', rate: 1 })
  assert.ok(scenes.length >= 3)
  assert.equal(scenes[0].shot, 'page-hero')
  for (let i = 0; i < scenes.length; i++) {
    assert.ok(scenes[i].customImage)
    assert.equal(scenes[i].evidence.kind, 'page-section')
    assert.ok(scenes[i].pageMotion)
    assert.ok(scenes[i].pageSection)
    assert.ok(scenes[i].onScreenText.split(/\s+/).length <= 11)
    if (i > 0) assert.notEqual(scenes[i].shot, scenes[i - 1].shot)
  }

  const sb = createStoryboard({ idea: 'Nimbus', mode: 'webpage', isDemo: true }, scenes, { format: '16:9', quality: '720p', voice: 'kabir' })
  const check = validateStoryboard(sb, { mode: 'webpage' })
  assert.equal(check.valid, true, check.errors.join('; '))
  assert.equal(sb.scenes[0].shot, 'page-hero')
  assert.equal(sb.scenes[0].customImage, scenes[0].customImage)
  assert.equal(sb.scenes[0].evidence.kind, 'page-section')
  for (const s of sb.scenes) assert.ok(s.pageMotion && s.pageSection)
})

test('learn.js records eval + critique outcomes, persists a ledger, and ranks arms', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'vidsmith-ledger-'))
  try {
    const path = join(dir, 'learning.json')
    const passed = [{ name: 'streams', status: 'PASS' }, { name: 'loudness', status: 'PASS' }]
    const failed = [{ name: 'streams', status: 'FAIL' }, { name: 'loudness', status: 'FAIL' }]
    assert.ok(outcomeScore({ checks: passed, critique: { passed: true, highCount: 0, medCount: 0 } }).reward > 0.95)
    assert.ok(outcomeScore({ checks: failed, critique: { passed: false, highCount: 2, medCount: 1 } }).reward < 0.3)

    const first = recordOutcome(emptyLedger(), {
      idea: 'Alpha launch', mode: 'launch', format: '9:16', vibe: 'cobalt-pop', variant: 'v1',
      eval: { checks: passed }, critique: { passed: true, highCount: 0, medCount: 0, problems: [] },
    })
    const second = recordOutcome(first.ledger, {
      idea: 'Beta launch', mode: 'launch', format: '9:16', vibe: 'mono-noir', variant: 'v0',
      eval: { checks: failed }, critique: { passed: false, highCount: 2, medCount: 1, problems: [{ dimension: 'hook', severity: 'high' }] },
    })
    assert.equal(second.ledger.runs.length, 2)
    assert.equal(ideaMemory(second.ledger, 'alpha launch').lastVibe, 'cobalt-pop')
    assert.ok(second.ledger.failures['launch:mono-noir'].count === 1)
    assert.equal(await saveLedger(second.ledger, path), true)
    const loaded = await loadLedger(path)
    assert.equal(loaded.runs.length, 2)
    assert.equal(loaded.ideaMemory['alpha launch'].lastVariant, 'v1')

    const ranked = rankArms(['mono-noir', 'cobalt-pop'], { ledger: loaded, mode: 'launch', idea: 'Gamma', seed: '1' })
    assert.equal(ranked[0].id, 'cobalt-pop')
    const summary = summarizeLedger(loaded)
    assert.equal(summary.totalRuns, 2)
    assert.ok(summary.arms.some((a) => a.key === 'cobalt-pop' && a.pulls === 1))
    assert.equal(summary.failures.length, 1)

    await writeFile(path, '{not json')
    assert.equal((await loadLedger(path)).runs.length, 0)
    assert.equal(await loadLedger(join(dir, 'missing.json')).then((l) => l.runs.length), 0)
    assert.equal(await saveLedger(loaded, null), false)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('resolveDirection uses the ledger for auto picks, avoids immediate repeats, and honors explicit vibes', () => {
  const good = [{ name: 'streams', status: 'PASS' }]
  let ledger = emptyLedger()
  for (let i = 0; i < 4; i++) {
    ledger = recordOutcome(ledger, {
      idea: 'Same idea', mode: 'launch', vibe: 'cobalt-pop', variant: 'v2',
      eval: { checks: good }, critique: { passed: true, highCount: 0, medCount: 0, problems: [] },
    }).ledger
  }
  ledger = recordOutcome(ledger, {
    idea: 'Other idea', mode: 'launch', vibe: 'mono-noir', variant: 'v0',
    eval: { checks: [{ name: 'streams', status: 'FAIL' }] },
  }).ledger

  const noLedgerA = resolveDirection('auto', { idea: 'Same idea', seed: '7' })
  const noLedgerB = resolveDirection('auto', { idea: 'Same idea', seed: '7' })
  assert.equal(noLedgerA.id, noLedgerB.id)

  const fresh = resolveDirection('auto', { idea: 'Brand new idea', mode: 'launch', ledger })
  assert.equal(fresh.id, 'cobalt-pop')
  const repeated = resolveDirection('auto', { idea: 'Same idea', mode: 'launch', ledger })
  assert.notEqual(repeated.id, 'cobalt-pop')
  assert.equal(resolveDirection('mono-noir', { idea: 'Same idea', ledger }).id, 'mono-noir')

  const oneWin = recordOutcome(emptyLedger(), {
    idea: 'First idea', mode: 'launch', vibe: 'cobalt-pop', variant: 'v2',
    eval: { checks: good }, critique: { passed: true, highCount: 0, medCount: 0, problems: [] },
  }).ledger
  const rotated = resolveDirection('auto', { idea: 'Another new idea', mode: 'launch', ledger: oneWin })
  assert.notEqual(rotated.id, 'cobalt-pop')

  const oneFail = recordOutcome(emptyLedger(), {
    idea: 'Failed idea', mode: 'launch', vibe: 'cobalt-pop', variant: 'v2',
    eval: { checks: [{ name: 'streams', status: 'FAIL' }] },
    critique: { passed: false, highCount: 1, medCount: 0, problems: [{ dimension: 'hook', severity: 'high' }] },
  }).ledger
  const afterFail = resolveDirection('auto', { idea: 'Another new idea', mode: 'launch', ledger: oneFail })
  assert.notEqual(afterFail.id, 'cobalt-pop')
})

test('genes.js yields distinct coherent variants and learns winning variants without repeating an idea', () => {
  for (const dir of DIRECTIONS) {
    const variants = listVariants(dir, VARIANT_COUNT)
    assert.equal(variants.length, VARIANT_COUNT)
    assert.equal(new Set(variants.map((v) => JSON.stringify(v.genes))).size, VARIANT_COUNT, `${dir.id} variants must be distinct`)
    const pools = GENE_POOLS[dir.id]
    for (const v of variants) {
      assert.ok(pools.grammar.includes(v.genes.stageGrammar) || v.genes.stageGrammar === dir.stageGrammar)
      assert.ok(pools.cardStyle.includes(v.genes.cardStyle) || v.genes.cardStyle === dir.cardStyle)
      assert.ok(['calm', 'steady', 'snappy'].includes(v.genes.motionPace))
    }
  }
  const dir = DIRECTIONS.find((d) => d.id === 'swiss-modern')
  const a = selectDesignVariant(dir, { idea: 'Same', seed: '42', mode: 'launch' })
  const b = selectDesignVariant(dir, { idea: 'Same', seed: '42', mode: 'launch' })
  assert.deepEqual(a.genes, b.genes)
  assert.equal(a.variant, b.variant)

  const goodEntry = (idea, variant) => ({
    idea, mode: 'launch', vibe: 'swiss-modern', variant,
    eval: { checks: [{ name: 'streams', status: 'PASS' }] },
    critique: { passed: true, highCount: 0, medCount: 0, problems: [] },
  })
  let ledger = emptyLedger()
  for (let i = 0; i < 4; i++) ledger = recordOutcome(ledger, goodEntry(`Older ${i}`, 'v3')).ledger
  for (const [i, variant] of ['v0', 'v1', 'v2', 'v4'].entries()) {
    ledger = recordOutcome(ledger, goodEntry(`Recent ${i}`, variant)).ledger
  }
  ledger = recordOutcome(ledger, {
    idea: 'Bad one', mode: 'launch', vibe: 'swiss-modern', variant: 'v5',
    eval: { checks: [{ name: 'streams', status: 'FAIL' }] },
  }).ledger
  const picked = selectDesignVariant(dir, { idea: 'Brand new', seed: '1', mode: 'launch', ledger })
  assert.equal(picked.variant, 'v3')

  ledger.ideaMemory.same = { lastVibe: 'swiss-modern', lastVariant: 'v3', runs: 1 }
  const repeated = selectDesignVariant(dir, { idea: 'Same', seed: '1', mode: 'launch', ledger })
  assert.notEqual(repeated.variant, 'v3')

  const recentLedger = recordOutcome(ledger, goodEntry('Newest', 'v6')).ledger
  const afterRecent = selectDesignVariant(dir, { idea: 'Brand new', seed: '1', mode: 'launch', ledger: recentLedger })
  assert.notEqual(afterRecent.variant, 'v6')

  const pinned = resolveVariant(dir, { variant: 'v3' })
  assert.equal(pinned.variant, 'v3')
  const expectedV3 = listVariants(dir, VARIANT_COUNT).find((v) => v.id === 'v3')
  assert.deepEqual(pinned.genes, expectedV3.genes)
  assert.equal(resolveVariant(dir, { variant: 'bogus' }), null)
})

test('critique cleans em dashes and iterates fix + re-render rounds', async () => {
  assert.equal(cleanEmDashes('Fast — clean — ready.'), 'Fast, clean, ready.')
  const sb = {
    mode: 'launch',
    scenes: [
      { role: 'Hook', shot: 'full-bleed-ui', onScreenText: 'Fast — launch', narration: 'Made for teams — fast and clean.', duration: 4 },
      { role: 'CTA', shot: 'split', onScreenText: 'Start now', narration: 'Open the tool and try it today.', duration: 4 },
    ],
  }
  const review = reviewAsStrictEditor({
    storyboard: sb,
    project: { spec: { mode: 'launch' }, timings: [{ start: 0, duration: 4 }, { start: 4, duration: 4 }] },
    samples: [],
    techEval: { passed: false, checks: [] },
  })
  const emProblem = review.problems.find((p) => p.fix?.field === 'emDash')
  assert.ok(emProblem)
  const fixed = applyCritiqueFixes(sb, [emProblem])
  assert.equal(fixed.applied.length, 1)
  assert.equal(/—/.test(JSON.stringify(fixed.storyboard)), false)
  assert.ok(scoreReview(review, { fails: 1, warns: 0 }) < scoreReview({ highCount: 0, medCount: 0 }, { fails: 0, warns: 0 }))

  const dir = await mkdtemp(join(tmpdir(), 'vidsmith-refine-'))
  try {
    await writeFile(join(dir, 'project.json'), JSON.stringify({
      spec: { mode: 'launch', idea: 'Refine demo' },
      scenes: sb.scenes,
      timings: [{ start: 0, duration: 4 }, { start: 4, duration: 4 }],
    }, null, 2))
    await writeFile(join(dir, 'storyboard.json'), JSON.stringify(sb, null, 2))
    let rerenders = 0
    const report = await critiqueOutput(dir, {
      maxRounds: 2,
      rerender: true,
      rerenderFn: async () => { rerenders += 1 },
    })
    assert.equal(rerenders, 1)
    assert.equal(report.rerendered, true)
    assert.equal(report.fixesApplied.length, 1)
    assert.match(report.fixesApplied[0], /Replace em dashes/)
    assert.ok(report.rounds.length >= 2)
    assert.equal(report.finalTechnicalPassed, false)
    const saved = JSON.parse(await readFile(join(dir, 'storyboard.json'), 'utf8'))
    assert.equal(/—/.test(JSON.stringify(saved)), false)
    const critiqueFile = JSON.parse(await readFile(join(dir, 'critique.json'), 'utf8'))
    assert.equal(critiqueFile.fixesApplied.length, 1)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
