// Vidsmith app screen recorder — launches an optional dev command, records a live
// web app via Playwright's recordVideo, syncs steps to scene durations,
// tracks cursor/click coordinates for Screen Studio-style zoom & ripples,
// and saves the raw screen capture (.webm).
import { execFile, spawn } from 'node:child_process'
import { copyFile, mkdir, mkdtemp, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { launchBrowser, videoSize } from './render.js'

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function waitForUrl(url, { timeoutMs = 30000, child = null } = {}) {
  const deadline = Date.now() + timeoutMs
  let lastError = ''
  while (Date.now() < deadline) {
    if (child && child.exitCode !== null) {
      throw new Error(`Dev server exited early (code ${child.exitCode}) before ${url} was reachable. Check the --cmd command.`)
    }
    try {
      const res = await fetch(url)
      if (res.status < 500) return true
      lastError = `HTTP ${res.status}`
    } catch (e) {
      lastError = e.message
    }
    await sleep(500)
  }
  throw new Error(`Timed out waiting for ${url} after ${Math.round(timeoutMs / 1000)}s${lastError ? ` (${lastError})` : ''}`)
}

function killTree(child) {
  if (!child?.pid) return
  if (process.platform === 'win32') {
    execFile('taskkill', ['/pid', String(child.pid), '/T', '/F'], () => {})
  } else {
    try { process.kill(-child.pid, 'SIGTERM') } catch { try { child.kill('SIGTERM') } catch { /* noop */ } }
  }
}

function resolveLocator(page, target) {
  return target.startsWith('text=') || /^[.#[]/.test(target)
    ? page.locator(target).first()
    : page.getByText(target, { exact: false }).first()
}

function resolveInputLocator(page, target) {
  return /^[.#[]/.test(target)
    ? page.locator(target).first()
    : page.getByPlaceholder(target, { exact: false }).or(page.getByLabel(target, { exact: false })).or(page.locator('textarea, input[type="text"], input:not([type])').first())
}

async function trackBox(loc, size, t0, events, kind = 'click') {
  const box = await loc.boundingBox({ timeout: 5000 }).catch(() => null)
  if (box) {
    const nx = Math.max(0.08, Math.min(0.92, (box.x + box.width / 2) / size.width))
    const ny = Math.max(0.08, Math.min(0.92, (box.y + box.height / 2) / size.height))
    const nw = Math.min(0.9, Math.max(0.04, box.width / size.width))
    const nh = Math.min(0.9, Math.max(0.04, box.height / size.height))
    events.push({ time: Math.max(0, (Date.now() - t0) / 1000), nx, ny, nw, nh, kind })
  }
}

async function runStep(page, step, size, t0, events, stepIndex = 0) {
  const kind = String(step.kind || step.action || '').toLowerCase()
  const target = step.target || step.selector || ''
  const value = String(step.value ?? '')
  switch (kind) {
    case 'goto':
      await page.goto(target, { waitUntil: 'load', timeout: 20000 })
      break
    case 'wait':
      await page.waitForTimeout(Number(value) || 1500)
      break
    case 'waitfor':
    case 'wait_for': {
      const loc = resolveLocator(page, target)
      await loc.waitFor({ state: 'visible', timeout: Number(value) || 15000 })
      await trackBox(loc, size, t0, events, 'focus')
      await page.waitForTimeout(400)
      break
    }
    case 'scroll': {
      if (target) {
        const loc = resolveLocator(page, target)
        await loc.scrollIntoViewIfNeeded({ timeout: 5000 })
      } else {
        const px = Number(value) || 500
        await page.evaluate((y) => window.scrollBy({ top: y, behavior: 'smooth' }), px)
      }
      await page.waitForTimeout(600)
      break
    }
    case 'click': {
      const loc = resolveLocator(page, target)
      await trackBox(loc, size, t0, events, 'click')
      await loc.click({ timeout: 8000 })
      await page.waitForTimeout(400)
      break
    }
    case 'highlight':
    case 'focus': {
      const loc = resolveLocator(page, target)
      await loc.scrollIntoViewIfNeeded({ timeout: 5000 })
      await trackBox(loc, size, t0, events, 'focus')
      await page.waitForTimeout(Number(value) || 1000)
      break
    }
    case 'type': {
      const loc = resolveInputLocator(page, target).first()
      await trackBox(loc, size, t0, events, 'focus')
      await loc.click({ timeout: 5000 })
      await loc.pressSequentially(value, { delay: Number(step.delay) || 42 })
      await page.waitForTimeout(350)
      break
    }
    case 'fill': {
      const loc = resolveInputLocator(page, target).first()
      await trackBox(loc, size, t0, events, 'focus')
      await loc.fill(value, { timeout: 8000 })
      await page.waitForTimeout(400)
      break
    }
    case 'upload': {
      const loc = target ? page.locator(target).first() : page.locator('input[type="file"]').first()
      await loc.setInputFiles(value, { timeout: 8000 })
      await page.waitForTimeout(700)
      break
    }
    case 'press':
      await page.keyboard.press(value || 'Enter')
      await page.waitForTimeout(500)
      break
    case 'hover':
      await resolveLocator(page, target).hover({ timeout: 5000 })
      await page.waitForTimeout(400)
      break
    default:
      await page.waitForTimeout(600)
  }
  return stepIndex
}

async function autoShowcase(page, durationSec) {
  const totalMs = Math.max(4000, durationSec * 1000)
  const slices = Math.max(3, Math.floor(totalMs / 2500))
  const stepMs = Math.floor(totalMs / slices)
  await page.waitForTimeout(Math.min(1500, stepMs))
  const maxY = await page.evaluate(() => Math.max(0, document.body.scrollHeight - window.innerHeight)).catch(() => 0)
  for (let i = 1; i < slices; i++) {
    if (maxY > 50) {
      const y = Math.round((maxY * i) / Math.max(1, slices - 1))
      await page.evaluate((top) => window.scrollTo({ top, behavior: 'smooth' }), y).catch(() => {})
    }
    await page.waitForTimeout(stepMs)
  }
}

export async function captureTerminalCommands(commands = [], { cwd, timeoutMs = 15000 } = {}) {
  const lines = []
  for (const rawCmd of commands) {
    const cmd = String(rawCmd || '').trim()
    if (!cmd) continue
    lines.push({ kind: 'cmd', text: cmd })
    const out = await new Promise((resolve) => {
      const child = spawn(cmd, { shell: true, cwd: cwd || process.cwd(), timeout: timeoutMs })
      let stdout = ''
      let stderr = ''
      child.stdout.on('data', (d) => { stdout += d.toString() })
      child.stderr.on('data', (d) => { stderr += d.toString() })
      child.on('error', (err) => resolve({ code: 1, stdout: '', stderr: err.message }))
      child.on('close', (code) => resolve({ code: code ?? 0, stdout, stderr }))
    })
    const outLines = out.stdout.replace(/\r/g, '').split('\n').map((l) => l.trimEnd()).filter(Boolean).slice(0, 5)
    const errLines = out.stderr.replace(/\r/g, '').split('\n').map((l) => l.trimEnd()).filter(Boolean).slice(0, 3)
    outLines.forEach((l) => lines.push({ kind: 'out', text: l.slice(0, 72) }))
    if (out.code !== 0) errLines.forEach((l) => lines.push({ kind: 'err', text: l.slice(0, 72) }))
  }
  return lines
}

/**
 * Record a live web app session to `outVideo` (.webm) and return cursor/zoom `events`.
 */
export async function captureApp({ url, cmd, cwd, steps = [], sceneDurations = [], format = '16:9', quality = '720p', durationSec = 20, outVideo, outPreview }) {
  let server = null
  const tmpDir = await mkdtemp(join(tmpdir(), 'vidsmith-cap-'))
  const events = []
  const warnings = []
  try {
    if (cmd) {
      server = spawn(cmd, { shell: true, cwd: cwd || process.cwd(), stdio: 'ignore', detached: process.platform !== 'win32' })
      await waitForUrl(url, { child: server })
    }

    const [width, height] = videoSize(format, quality)
    const size = { width, height }
    const browser = await launchBrowser()
    let rawWebm = null
    let startOffsetSec = 0
    try {
      // Warm up routes first so dev servers (Next.js/Vite) pre-compile before recording starts
      const warmCtx = await browser.newContext({ viewport: size })
      const warmPage = await warmCtx.newPage()
      await warmPage.goto(url, { waitUntil: 'networkidle', timeout: 25000 }).catch(() => {})
      const extraUrls = new Set(
        (steps || []).filter((s) => String(s.kind || '').toLowerCase() === 'goto' && s.target).map((s) => s.target)
      )
      for (const s of (steps || [])) {
        if (String(s.kind || '').toLowerCase() === 'click' && s.target) {
          const href = await warmPage.getByText(s.target, { exact: false }).first().getAttribute('href').catch(() => null)
          if (href && href.startsWith('/')) extraUrls.add(new URL(href, url).href)
        }
      }
      for (const u of extraUrls) {
        await warmPage.goto(u, { waitUntil: 'networkidle', timeout: 20000 }).catch(() => {})
      }
      await warmCtx.close()

      const context = await browser.newContext({
        viewport: size,
        recordVideo: { dir: tmpDir, size },
      })
      const videoCreatedAt = Date.now()
      const page = await context.newPage()
      await page.goto(url, { waitUntil: 'networkidle', timeout: 25000 }).catch(() =>
        page.goto(url, { waitUntil: 'load', timeout: 25000 })
      )
      await page.evaluate(() => document.fonts?.ready).catch(() => {})
      await page.waitForTimeout(700)
      startOffsetSec = Math.max(0, (Date.now() - videoCreatedAt) / 1000)

      // Align recording t=0 with Scene 1 (after Intro card, before Outro card)
      const hasSceneTags = steps.some((s) => s.scene !== undefined && s.scene !== null && s.scene !== '' && Number.isFinite(Number(s.scene)))
      const screenDuration = sceneDurations.length > 2
        ? sceneDurations.slice(1, -1).reduce((a, b) => a + b, 0)
        : durationSec

      const t0 = Date.now()
      if (outPreview) {
        await page.waitForTimeout(400)
        await page.screenshot({ path: outPreview }).catch(() => {})
      }

      const runOne = async (step, idx) => {
        try {
          await runStep(page, step, size, t0, events, idx)
        } catch (e) {
          const label = `Step ${idx + 1} (${String(step.kind || step.action || 'unknown')}${step.target || step.selector ? ` "${step.target || step.selector}"` : ''})`
          warnings.push(`${label} failed: ${e.message}`)
        }
      }

      if (hasSceneTags && sceneDurations.length > 2) {
        // `scene` tags are 1-based among live demo scenes (the scenes between intro and outro cards).
        // Clamp out-of-range tags to the last visible scene so steps are never silently dropped.
        const visibleCount = Math.max(1, sceneDurations.length - 2)
        const slotOf = (step) => {
          const n = Number(step.scene)
          if (!Number.isFinite(n)) return 1
          return Math.max(1, Math.min(visibleCount, Math.round(n)))
        }
        let screenOffset = 0
        for (let si = 1; si < sceneDurations.length - 1; si++) {
          const targetStartMs = screenOffset * 1000
          const nowMs = Date.now() - t0
          if (targetStartMs > nowMs) await page.waitForTimeout(targetStartMs - nowMs)
          const sceneSteps = steps
            .map((s, i) => ({ step: s, idx: i }))
            .filter(({ step }) => slotOf(step) === si)
          for (const { step, idx } of sceneSteps) await runOne(step, idx)
          screenOffset += sceneDurations[si]
        }
        const remMs = screenDuration * 1000 - (Date.now() - t0)
        if (remMs > 0) await page.waitForTimeout(remMs)
      } else if (steps && steps.length) {
        for (let i = 0; i < steps.length; i++) await runOne(steps[i], i)
        const elapsed = (Date.now() - t0) / 1000
        if (elapsed < screenDuration) await page.waitForTimeout((screenDuration - elapsed) * 1000)
      } else {
        await autoShowcase(page, screenDuration)
      }

      await context.close()
      const files = await readdir(tmpDir)
      const webm = files.find((f) => f.endsWith('.webm'))
      if (webm) rawWebm = join(tmpDir, webm)
    } finally {
      await browser.close()
    }

    if (!rawWebm) throw new Error('Playwright did not produce a screen recording.')
    await mkdir(join(outVideo, '..'), { recursive: true })
    await copyFile(rawWebm, outVideo)
    return { videoPath: outVideo, size, events, startOffsetSec, warnings }
  } finally {
    if (server) killTree(server)
    await rm(tmpDir, { recursive: true, force: true }).catch(() => {})
  }
}
