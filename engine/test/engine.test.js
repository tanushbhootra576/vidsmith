import test from 'node:test'
import assert from 'node:assert/strict'
import { join, dirname } from 'node:path'
import { tmpdir } from 'node:os'
import { readFile, writeFile, rm, mkdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import {
  buildChapters, buildSrt, fixScript, generateDirections, generateScript, normalizeFormat, resolveQuality, resolveVoice, scoreScript, slugify, snapDurationToBeat,
} from '../brain.js'
import { detectOfflineNeural, mp3Duration, normalizeSpokenText, parseVttCues, realignCueText, wavDuration } from '../voice.js'
import { auditContinuity, auditPace, evaluateOutput } from '../eval.js'
import { inspectRepoForSpec, loadDataUri, parseArgs } from '../cli.js'
import { buildReviewHtml } from '../review.js'
import { captureTerminalCommands } from '../capture.js'
import { getCachedVoice, hashSceneKey, saveCachedVoice } from '../cache.js'
import { LOUDNORM_FILTER, MUSIC_STYLES, hasAudioStream, synthesizeMusicWav } from '../edit.js'
import { DIRECTIONS, resolveDirection } from '../direction.js'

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
  assert.deepEqual(MUSIC_STYLES, ['off', 'ambient', 'beat', 'lofi', 'pulse', 'cinematic', 'chiptune', 'uplift'])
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

test('skill and release engine copies stay synchronized with source', async () => {
  const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
  const skillMain = await readFile(join(root, 'skill', 'vidsmith-video', 'SKILL.md'), 'utf8')
  const skillOpenCode = await readFile(join(root, '.opencode', 'skills', 'vidsmith-video', 'SKILL.md'), 'utf8')
  const skillRelease = await readFile(join(root, 'release', 'vidsmith-skill-engine', 'skill', 'vidsmith-video', 'SKILL.md'), 'utf8')
  assert.equal(skillOpenCode, skillMain)
  assert.equal(skillRelease, skillMain)

  const engineFiles = ['cli.js', 'brain.js', 'direction.js', 'cache.js', 'capture.js', 'voice.js', 'voice.ps1', 'render.js', 'review.js', 'edit.js', 'eval.js', 'package.json']
  for (const file of engineFiles) {
    const src = await readFile(join(root, 'engine', file), 'utf8')
    const rel = await readFile(join(root, 'release', 'vidsmith-skill-engine', 'engine', file), 'utf8')
    assert.equal(rel, src, `release/vidsmith-skill-engine/engine/${file} is out of sync with engine/${file}`)
  }
})
