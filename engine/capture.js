// Vidsmith app screen recorder — launches an optional dev command, records a live
// web app via Playwright's recordVideo, syncs steps to scene durations,
// tracks cursor/click coordinates for Screen Studio-style zoom & ripples,
// and saves the raw screen capture (.webm).
import { execFile, spawn } from 'node:child_process'
import { copyFile, mkdir, mkdtemp, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { launchBrowser, videoSize } from './render.js'

export const CAPTURE_HIDE_CSS = `
  html, body, * { scrollbar-width: none !important; -ms-overflow-style: none !important; }
  *::-webkit-scrollbar { display: none !important; width: 0 !important; height: 0 !important; }
  [data-sonner-toaster], .sonner-toaster, .Toastify, [data-hot-toast], [role="status"][data-toast], [class*="toast-container" i],
  nextjs-portal, #__next-build-watcher, [data-nextjs-dialog-overlay], vite-error-overlay, [data-vite-dev-overlay],
  #webpack-dev-server-client-overlay, .react-query-devtools, [data-devtools] {
    display: none !important;
    opacity: 0 !important;
    pointer-events: none !important;
  }
`

const REALISTIC_DEMO_SAMPLES = {
  email: 'alex.chen@acme.dev',
  name: 'Alex Chen',
  idea: 'Launch demo for Acme Analytics workspace',
  url: 'https://app.acme.dev',
  search: 'quarterly revenue',
  default: 'Acme Q4 launch metrics and onboarding flow',
}

export function resolveDemoInputValue(value, target = '') {
  const raw = String(value ?? '').trim()
  if (raw && !/^(test|foo|bar|baz|asdf|lorem|todo|sample)$/i.test(raw)) return raw
  const hint = String(target || '').toLowerCase()
  if (hint.includes('email')) return REALISTIC_DEMO_SAMPLES.email
  if (hint.includes('name')) return REALISTIC_DEMO_SAMPLES.name
  if (hint.includes('url') || hint.includes('link')) return REALISTIC_DEMO_SAMPLES.url
  if (hint.includes('search') || hint.includes('query')) return REALISTIC_DEMO_SAMPLES.search
  if (hint.includes('idea') || hint.includes('title') || hint.includes('prompt')) return REALISTIC_DEMO_SAMPLES.idea
  return REALISTIC_DEMO_SAMPLES.default
}

export function isRejectedScreenState({ text = '', hasVisualContent = false, hasErrorOverlay = false, isLoadingOnly = false } = {}) {
  const clean = String(text || '').trim()
  if (hasErrorOverlay) return { rejected: true, reason: 'Dev error overlay detected on captured page' }
  if (/\b(404\s*[-:|]?\s*(page\s*)?not found|this page could not be found|application error|internal server error|cannot get \/|err_connection_refused|500\s+internal)\b/i.test(clean)) {
    return { rejected: true, reason: `Error screen detected: "${clean.slice(0, 80)}"` }
  }
  if (isLoadingOnly) return { rejected: true, reason: 'Page remained stuck on a loading screen' }
  if (clean.length < 4 && !hasVisualContent) return { rejected: true, reason: 'Captured page appears blank (no visible text or media)' }
  return { rejected: false, reason: '' }
}

async function validateCapturedPage(page) {
  const state = await page.evaluate(() => {
    const text = (document.body?.innerText || '').trim()
    const hasVisual = Array.from(document.querySelectorAll('canvas, svg, img, video')).some((el) => {
      const r = el.getBoundingClientRect()
      return r.width > 24 && r.height > 24
    })
    const hasErrOverlay = Boolean(
      document.querySelector('vite-error-overlay, #webpack-dev-server-client-overlay, [data-nextjs-dialog-overlay]')
    )
    const loadingEl = document.querySelector('[aria-busy="true"], .loading, .spinner, [data-loading="true"], [role="progressbar"]')
    const loadingVisible = loadingEl ? (loadingEl.getBoundingClientRect().width > 0 && loadingEl.getBoundingClientRect().height > 0) : false
    const isLoadingOnly = loadingVisible && text.replace(/loading\.{0,3}|please wait\.{0,3}/gi, '').trim().length < 15
    return { text, hasVisualContent: hasVisual, hasErrorOverlay: hasErrOverlay, isLoadingOnly }
  }).catch(() => ({ text: 'ok', hasVisualContent: true, hasErrorOverlay: false, isLoadingOnly: false }))
  const check = isRejectedScreenState(state)
  if (check.rejected) {
    throw new Error(`Capture rejected: ${check.reason}`)
  }
}

async function sleep(ms) { return new Promise((r) => setTimeout(r, ms)) }

export async function waitForUrl(url, { timeoutMs = 30000, child = null } = {}) {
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

export function killTree(child) {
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

async function trackBox(loc, size, t0, events, kind = 'click', smoothMovePage = null) {
  const box = await loc.boundingBox({ timeout: 5000 }).catch(() => null)
  if (box) {
    const cx = Math.max(8, Math.min(size.width - 8, box.x + box.width / 2))
    const cy = Math.max(8, Math.min(size.height - 8, box.y + box.height / 2))
    if (smoothMovePage) {
      await smoothMovePage.mouse.move(cx, cy, { steps: 10 }).catch(() => {})
    }
    const nx = Math.max(0.08, Math.min(0.92, cx / size.width))
    const ny = Math.max(0.08, Math.min(0.92, cy / size.height))
    const nw = Math.min(0.9, Math.max(0.04, box.width / size.width))
    const nh = Math.min(0.9, Math.max(0.04, box.height / size.height))
    const t = Math.max(0, (Date.now() - t0) / 1000)
    const prev = events[events.length - 1]
    if (!prev || Math.abs(prev.time - t) > 0.12 || prev.kind !== kind) {
      events.push({ time: t, nx, ny, nw, nh, kind })
    }
  }
}

async function runStep(page, step, size, t0, events, stepIndex = 0) {
  const kind = String(step.kind || step.action || '').toLowerCase()
  const target = step.target || step.selector || ''
  const value = String(step.value ?? '')
  switch (kind) {
    case 'goto':
      await page.goto(target, { waitUntil: 'load', timeout: 20000 })
      await page.addStyleTag({ content: CAPTURE_HIDE_CSS }).catch(() => {})
      await validateCapturedPage(page)
      break
    case 'wait':
      await page.waitForTimeout(Math.min(1200, Number(value) || 400))
      break
    case 'waitfor':
    case 'wait_for': {
      const loc = resolveLocator(page, target)
      await loc.waitFor({ state: 'visible', timeout: Number(value) || 12000 })
      await trackBox(loc, size, t0, events, 'focus', page)
      await page.waitForTimeout(150)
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
      await page.waitForTimeout(250)
      break
    }
    case 'click': {
      const loc = resolveLocator(page, target)
      await trackBox(loc, size, t0, events, 'click', page)
      await loc.click({ timeout: 8000 })
      await page.waitForTimeout(120)
      break
    }
    case 'highlight':
    case 'focus': {
      const loc = resolveLocator(page, target)
      await loc.scrollIntoViewIfNeeded({ timeout: 5000 })
      await trackBox(loc, size, t0, events, 'focus', page)
      await page.waitForTimeout(Math.min(900, Number(value) || 450))
      break
    }
    case 'type': {
      const loc = resolveInputLocator(page, target).first()
      const demoVal = resolveDemoInputValue(value, target)
      await trackBox(loc, size, t0, events, 'focus', page)
      await loc.click({ timeout: 5000 })
      await loc.pressSequentially(demoVal, { delay: Number(step.delay) || 24 })
      await page.waitForTimeout(150)
      break
    }
    case 'fill': {
      const loc = resolveInputLocator(page, target).first()
      const demoVal = resolveDemoInputValue(value, target)
      await trackBox(loc, size, t0, events, 'focus', page)
      await loc.fill(demoVal, { timeout: 8000 })
      await page.waitForTimeout(150)
      break
    }
    case 'upload': {
      const loc = target ? page.locator(target).first() : page.locator('input[type="file"]').first()
      await loc.setInputFiles(value, { timeout: 8000 })
      await page.waitForTimeout(300)
      break
    }
    case 'press':
      await page.keyboard.press(value || 'Enter')
      await page.waitForTimeout(180)
      break
    case 'hover': {
      const loc = resolveLocator(page, target)
      await trackBox(loc, size, t0, events, 'focus', page)
      await loc.hover({ timeout: 5000 })
      await page.waitForTimeout(150)
      break
    }
    default:
      await page.waitForTimeout(200)
  }
  return stepIndex
}

async function autoShowcase(page, durationSec, size, t0, events) {
  const totalMs = Math.max(4000, durationSec * 1000)
  const slices = Math.max(6, Math.floor(totalMs / 900))
  const stepMs = Math.max(650, Math.floor(totalMs / slices))
  await page.mouse.move(Math.round(size.width * 0.35), Math.round(size.height * 0.45), { steps: 12 }).catch(() => {})
  await page.waitForTimeout(Math.min(350, stepMs))
  const maxY = await page.evaluate(() => Math.max(0, document.body.scrollHeight - window.innerHeight)).catch(() => 0)
  for (let i = 1; i < slices; i++) {
    if (maxY > 50) {
      const y = Math.round((maxY * i) / Math.max(1, slices - 1))
      await page.evaluate((top) => window.scrollTo({ top, behavior: 'smooth' }), y).catch(() => {})
    }
    const target = page.locator('h1, h2, button, a, [role="button"]').nth(i % 5)
    const box = await target.boundingBox({ timeout: 400 }).catch(() => null)
    if (box && box.width > 8 && box.height > 8) {
      const cx = Math.max(40, Math.min(size.width - 40, box.x + box.width / 2))
      const cy = Math.max(40, Math.min(size.height - 40, box.y + box.height / 2))
      await page.mouse.move(cx, cy, { steps: 10 }).catch(() => {})
      events.push({
        time: Math.max(0, (Date.now() - t0) / 1000),
        nx: Math.max(0.12, Math.min(0.88, cx / size.width)),
        ny: Math.max(0.12, Math.min(0.88, cy / size.height)),
        nw: Math.min(0.85, Math.max(0.06, box.width / size.width)),
        nh: Math.min(0.85, Math.max(0.06, box.height / size.height)),
        kind: 'focus',
      })
    } else {
      const mx = Math.round(size.width * (0.3 + 0.4 * ((i % 3) / 2)))
      const my = Math.round(size.height * (0.3 + 0.3 * ((i % 2))))
      await page.mouse.move(mx, my, { steps: 8 }).catch(() => {})
    }
    await page.waitForTimeout(Math.max(450, stepMs - 200))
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
        deviceScaleFactor: 2,
        recordVideo: { dir: tmpDir, size },
      })
      const videoCreatedAt = Date.now()
      const page = await context.newPage()
      let t0 = Date.now()
      await page.exposeFunction('__vidsmithLogClick', (ev) => {
        if (!ev) return
        const t = Math.max(0, (Date.now() - t0) / 1000)
        const prev = events[events.length - 1]
        if (!prev || Math.abs(prev.time - t) > 0.12 || prev.kind !== 'click') {
          events.push({ ...ev, time: t, kind: 'click' })
        }
      }).catch(() => {})
      await page.addInitScript((hideCss) => {
        const applyCss = () => {
          if (document.getElementById('__vidsmith_hide')) return
          const st = document.createElement('style')
          st.id = '__vidsmith_hide'
          st.textContent = hideCss
          ;(document.head || document.documentElement).appendChild(st)
        }
        if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', applyCss)
        else applyCss()
        document.addEventListener('click', (e) => {
          const target = e.target && e.target.closest ? (e.target.closest('button,a,[role="button"],input,select,textarea') || e.target) : e.target
          if (!target || !target.getBoundingClientRect) return
          const r = target.getBoundingClientRect()
          if (r.width <= 0 || r.height <= 0) return
          const vw = window.innerWidth || 1280
          const vh = window.innerHeight || 720
          window.__vidsmithLogClick?.({
            nx: Math.max(0.08, Math.min(0.92, (r.left + r.width / 2) / vw)),
            ny: Math.max(0.08, Math.min(0.92, (r.top + r.height / 2) / vh)),
            nw: Math.min(0.9, Math.max(0.04, r.width / vw)),
            nh: Math.min(0.9, Math.max(0.04, r.height / vh)),
          })
        }, true)
      }, CAPTURE_HIDE_CSS)
      await page.goto(url, { waitUntil: 'networkidle', timeout: 25000 }).catch(() =>
        page.goto(url, { waitUntil: 'load', timeout: 25000 })
      )
      await page.addStyleTag({ content: CAPTURE_HIDE_CSS }).catch(() => {})
      await page.evaluate(() => document.fonts?.ready).catch(() => {})
      await page.locator('[aria-busy="true"], .loading, .spinner, [data-loading="true"]').first().waitFor({ state: 'hidden', timeout: 4000 }).catch(() => {})
      await validateCapturedPage(page)
      await page.waitForTimeout(150)
      startOffsetSec = Math.max(0, (Date.now() - videoCreatedAt) / 1000)

      // Align recording t=0 with Scene 1 (after Intro card, before Outro card)
      const hasSceneTags = steps.some((s) => s.scene !== undefined && s.scene !== null && s.scene !== '' && Number.isFinite(Number(s.scene)))
      const screenDuration = sceneDurations.length
        ? sceneDurations.reduce((a, b) => a + b, 0)
        : durationSec

      t0 = Date.now()
      if (outPreview) {
        await page.waitForTimeout(150)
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
        await autoShowcase(page, screenDuration, size, t0, events)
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
