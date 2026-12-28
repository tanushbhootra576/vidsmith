// Core session recorder using Playwright
import { chromium } from 'playwright'
import { mkdir, writeFile, readFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { randomUUID } from 'node:crypto'

const SESSION_DIR = join(tmpdir(), 'sastra-sessions')

export async function startRecording({ audio = true, videoDir = SESSION_DIR } = {}) {
  await mkdir(videoDir, { recursive: true })
  const sessionId = randomUUID()
  const sessionPath = join(videoDir, sessionId)
  await mkdir(sessionPath, { recursive: true })

  const browser = await chromium.launch({
    headless: false,
    args: ['--autoplay-policy=no-user-gesture-required', '--disable-web-security'],
  })

  const context = await browser.newContext({
    recordVideo: { dir: sessionPath, size: { width: 1920, height: 1080 } },
    viewport: { width: 1920, height: 1080 },
  })

  const page = await context.newPage()
  await page.goto('about:blank')
  await page.evaluate(() => {
    document.body.style.margin = '0'
    document.body.style.background = '#1a1a2e'
    document.body.style.color = '#eaeaea'
    document.body.style.fontFamily = 'Monaco, Menlo, monospace'
    document.body.style.padding = '20px'
    document.body.innerHTML = '<pre id="term" style="font-size:14px;line-height:1.5"></pre>'
  })

  const meta = { id: sessionId, startedAt: Date.now(), videoDir: sessionPath, audio }
  await writeFile(join(sessionPath, 'session.json'), JSON.stringify(meta, null, 2))

  return { sessionId, sessionPath, browser, context, page }
}

export async function stopRecording({ browser, context, sessionPath }) {
  await context.close()
  await browser.close()

  const files = await listFiles(sessionPath)
  const videoFile = files.find(f => f.endsWith('.webm'))
  return { videoPath: videoFile ? join(sessionPath, videoFile) : null, sessionPath }
}

export async function listFiles(dir) {
  const { readdir } = await import('node:fs/promises')
  try { return await readdir(dir) } catch { return [] }
}

export async function getSession(sessionId) {
  const sessionPath = join(SESSION_DIR, sessionId)
  const metaPath = join(sessionPath, 'session.json')
  try { return JSON.parse(await readFile(metaPath, 'utf8')) } catch { return null }
}