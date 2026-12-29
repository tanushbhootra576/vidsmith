import { uid } from './viral'

export type StepKind = 'goto' | 'fill' | 'click' | 'press' | 'wait' | 'scroll' | 'screenshot' | 'record' | 'note'

export interface AgentStep {
  id: string
  kind: StepKind
  target: string
  value: string
  note: string
}

/** Quote any value as a safe TypeScript string literal. */
function lit(value: string): string {
  return JSON.stringify(value)
}

/** Escape a value for use inside a RegExp(...) literal string. */
function regexSource(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function cleanQuoted(value: string): string {
  return value.trim().replace(/^["'“”]+|["'“”]+$/g, '').trim()
}

export function planTask(task: string, startUrl: string): AgentStep[] {
  const steps: AgentStep[] = []
  const url = startUrl.trim() || 'https://www.google.com'
  steps.push({ id: uid(), kind: 'goto', target: url, value: '', note: 'Open the starting page' })

  const text = task.trim()
  const lower = text.toLowerCase()

  const searchMatch = text.match(/search(?:\s+for)?\s+(.+?)(?:\s+on\s+[A-Za-z]+|\s+and\s+|$)/i)
  if (searchMatch) {
    const q = cleanQuoted(searchMatch[1])
    if (q) {
      steps.push({ id: uid(), kind: 'fill', target: 'search box', value: q, note: `Type "${q}" into the search box` })
      steps.push({ id: uid(), kind: 'press', target: 'Enter', value: 'Enter', note: 'Submit the search' })
      steps.push({ id: uid(), kind: 'wait', target: 'results', value: '2000', note: 'Wait for results to load' })
    }
  }

  const typeMatch = text.match(/\btype\s+(.+?)\s+(?:in|into)\s+(.+?)(?:\s+and\s+|$)/i)
  if (typeMatch) {
    const value = cleanQuoted(typeMatch[1])
    const target = cleanQuoted(typeMatch[2])
    steps.push({ id: uid(), kind: 'fill', target, value, note: `Fill ${target} with "${value}"` })
  }

  const clickMatch = text.match(/\bclick\s+(?:on\s+)?(.+?)(?:\s+and\s+|$)/i)
  if (clickMatch) {
    const target = cleanQuoted(clickMatch[1]).replace(/[.,;]$/, '')
    if (target && !/screenshot|record|capture|snap/i.test(target)) {
      steps.push({ id: uid(), kind: 'click', target, value: '', note: `Click "${target}"` })
      steps.push({ id: uid(), kind: 'wait', target: 'page', value: '1500', note: 'Wait for the click result' })
    }
  }

  if (/\bscroll\b/i.test(lower)) {
    steps.push({ id: uid(), kind: 'scroll', target: 'page down', value: '800', note: 'Scroll down to reveal more content' })
  }
  if (/screenshot|capture|snap/i.test(lower)) {
    steps.push({ id: uid(), kind: 'screenshot', target: 'full page', value: '', note: 'Take a screenshot of the current page' })
  }
  if (/\brecord\b|\bvideo\b/i.test(lower)) {
    steps.push({ id: uid(), kind: 'record', target: 'session video', value: '', note: 'Record the browsing session as video' })
  }
  if (/\blog ?in\b|\bsign ?in\b/i.test(lower)) {
    steps.push({ id: uid(), kind: 'note', target: 'credentials', value: '', note: 'Login needs credentials. The Playwright script runs headed; sign in manually in that window, then continue.' })
  }

  if (steps.length === 1) {
    steps.push({ id: uid(), kind: 'note', target: 'task', value: text, note: 'Task captured at a high level. Edit the steps below, then export the Playwright script.' })
  }
  steps.push({ id: uid(), kind: 'screenshot', target: 'full page', value: '', note: 'Final screenshot as proof' })
  return steps
}

function fieldSelector(target: string): string {
  if (/search/i.test(target)) {
    return `page.getByRole('searchbox').or(page.getByPlaceholder(/search/i)).first()`
  }
  const re = regexSource(target)
  return `page.getByLabel(new RegExp(${lit(re)}, 'i')).or(page.getByPlaceholder(new RegExp(${lit(re)}, 'i'))).first()`
}

function clickSelector(target: string): string {
  const re = regexSource(target)
  return `page.getByRole('link', { name: new RegExp(${lit(re)}, 'i') }).or(page.getByRole('button', { name: new RegExp(${lit(re)}, 'i') })).or(page.getByText(new RegExp(${lit(re)}, 'i'))).first()`
}

function commentLine(note: string): string {
  return String(note).replace(/\r?\n/g, ' ')
}

export function toPlaywright(steps: AgentStep[], taskName: string): string {
  const hasScreenshots = steps.some((s) => s.kind === 'screenshot')
  const lines: string[] = [
    `// Vidsmith - generated browser automation`,
    `// Task: ${commentLine(taskName)}`,
    `// Run:  npx playwright install chromium   (once)`,
    `//       npx playwright test agent.spec.ts --headed`,
    ``,
    `import { test, expect } from '@playwright/test'`,
  ]
  if (hasScreenshots) lines.push(`import { mkdir } from 'node:fs/promises'`)
  lines.push(``)
  lines.push(`test(${lit(taskName.slice(0, 60) || 'automation')}, async ({ page }) => {`)
  lines.push(`  // Session video is recorded via playwright.config (video: 'on')`)
  if (hasScreenshots) lines.push(`  await mkdir('screenshots', { recursive: true })`)

  const gotoStep = steps.find((s) => s.kind === 'goto')
  if (gotoStep) lines.push(`  await page.goto(${lit(gotoStep.target)})`)

  let shot = 0
  let sawClick = false
  for (const s of steps) {
    if (s.kind === 'goto') continue
    lines.push(`  // ${commentLine(s.note)}`)
    switch (s.kind) {
      case 'fill':
        lines.push(`  await ${fieldSelector(s.target)}.fill(${lit(s.value)})`)
        break
      case 'press':
        lines.push(`  await page.keyboard.press(${lit(s.value || 'Enter')})`)
        break
      case 'click':
        sawClick = true
        lines.push(`  await ${clickSelector(s.target)}.click()`)
        break
      case 'wait': {
        const ms = Math.max(0, Math.min(60_000, parseInt(s.value || '1500', 10) || 1500))
        lines.push(`  await page.waitForTimeout(${ms})`)
        break
      }
      case 'scroll': {
        const px = parseInt(s.value || '800', 10) || 800
        lines.push(`  await page.mouse.wheel(0, ${px})`)
        break
      }
      case 'screenshot':
        shot += 1
        lines.push(`  await page.screenshot({ path: 'screenshots/step-${shot}.png', fullPage: true })`)
        break
      case 'record':
        lines.push(`  // Video capture is handled by Playwright config (video: 'on').`)
        break
      case 'note':
        lines.push(`  // ${commentLine(s.note)}`)
        break
    }
  }
  if (sawClick) lines.push(`  await expect(page.locator('body')).toBeVisible()`)
  lines.push(`})`)
  lines.push(``)
  return lines.join('\n')
}

export const PLAYWRIGHT_CONFIG_HINT = `// playwright.config.ts (add this)
// import { defineConfig } from '@playwright/test'
// export default defineConfig({
//   use: {
//     headless: false,          // watch the browser work
//     video: 'on',              // record every run
//     screenshot: 'only-on-failure',
//   },
// })`
