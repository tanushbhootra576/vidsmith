import { uid } from './viral'

export type StepKind = 'goto' | 'fill' | 'click' | 'press' | 'wait' | 'scroll' | 'screenshot' | 'record' | 'note'

export interface AgentStep {
  id: string
  kind: StepKind
  target: string
  value: string
  note: string
}

function quoted(s: string): string {
  return s.replace(/"/g, "'").trim()
}

export function planTask(task: string, startUrl: string): AgentStep[] {
  const steps: AgentStep[] = []
  const url = startUrl.trim() || 'https://www.google.com'
  steps.push({ id: uid(), kind: 'goto', target: url, value: '', note: 'Open the starting page' })

  const text = task.trim()
  const lower = text.toLowerCase()

  const searchMatch = lower.match(/search(?: for)?\s+(.+?)(?:\s+on\s+|\s+and\s+|$)/)
  if (searchMatch) {
    const q = text.slice(lower.indexOf(searchMatch[1]), lower.indexOf(searchMatch[1]) + searchMatch[1].length)
    steps.push({ id: uid(), kind: 'fill', target: 'search box', value: q, note: `Type "${q}" into the search box` })
    steps.push({ id: uid(), kind: 'press', target: 'Enter', value: 'Enter', note: 'Submit the search' })
    steps.push({ id: uid(), kind: 'wait', target: 'results', value: '2000', note: 'Wait for results to load' })
  }

  const typeMatch = lower.match(/type\s+(.+?)\s+(?:in|into)\s+(.+?)(?:\s+and\s+|$)/)
  if (typeMatch) {
    steps.push({ id: uid(), kind: 'fill', target: typeMatch[2], value: typeMatch[1], note: `Fill ${typeMatch[2]} with "${typeMatch[1]}"` })
  }

  const clickMatch = lower.match(/click\s+(?:on\s+)?(.+?)(?:\s+and\s+|$)/)
  if (clickMatch && !/screenshot|record/.test(clickMatch[1])) {
    steps.push({ id: uid(), kind: 'click', target: clickMatch[1], value: '', note: `Click "${clickMatch[1]}"` })
    steps.push({ id: uid(), kind: 'wait', target: 'page', value: '1500', note: 'Wait for the click result' })
  }

  if (/scroll/.test(lower)) {
    steps.push({ id: uid(), kind: 'scroll', target: 'page down', value: '800', note: 'Scroll down to reveal more content' })
  }
  if (/screenshot|capture|snap/.test(lower)) {
    steps.push({ id: uid(), kind: 'screenshot', target: 'full page', value: '', note: 'Take a screenshot of the current page' })
  }
  if (/record|video/.test(lower)) {
    steps.push({ id: uid(), kind: 'record', target: 'session video', value: '', note: 'Record the browsing session as video' })
  }
  if (/log ?in|sign ?in/.test(lower)) {
    steps.push({ id: uid(), kind: 'note', target: 'credentials', value: '', note: 'Login needs credentials — the Playwright script pauses ( headed ) so you can log in manually once.' })
  }

  if (steps.length === 1) {
    steps.push({ id: uid(), kind: 'note', target: 'task', value: text, note: 'Task understood at a high level. Edit steps below, then generate the Playwright script.' })
  }
  steps.push({ id: uid(), kind: 'screenshot', target: 'full page', value: '', note: 'Final screenshot as proof' })
  return steps
}

export function toPlaywright(steps: AgentStep[], taskName: string): string {
  const lines: string[] = [
    `// Sastra Studio — generated browser automation`,
    `// Task: ${taskName}`,
    `// Run:  npx playwright install chromium   (once)`,
    `//       npx playwright test agent.spec.ts --headed`,
    ``,
    `import { test, expect } from '@playwright/test'`,
    ``,
    `test('${quoted(taskName.slice(0, 60) || 'automation')}', async ({ page }) => {`,
    `  // Full-session video recording is enabled in playwright.config (video: 'retain-on-failure')`,
  ]
  const gotoStep = steps.find((s) => s.kind === 'goto')
  if (gotoStep) lines.push(`  await page.goto('${quoted(gotoStep.target)}')`)

  let shot = 0
  for (const s of steps) {
    if (s.kind === 'goto') continue
    lines.push(`  // ${s.note}`)
    switch (s.kind) {
      case 'fill': {
        const sel = /search/i.test(s.target) ? `page.getByRole('searchbox').first()` : `page.getByLabel(/.*${quoted(s.target.split(' ')[0])}.*/i)`
        lines.push(`  await ${sel}.fill('${quoted(s.value)}')`)
        break
      }
      case 'press':
        lines.push(`  await page.keyboard.press('${quoted(s.value || 'Enter')}')`)
        break
      case 'click':
        lines.push(`  await page.getByText(/.*${quoted(s.target)}.*/i).first().click()`)
        break
      case 'wait':
        lines.push(`  await page.waitForTimeout(${parseInt(s.value || '1500', 10) || 1500})`)
        break
      case 'scroll':
        lines.push(`  await page.mouse.wheel(0, ${parseInt(s.value || '800', 10) || 800})`)
        break
      case 'screenshot':
        shot += 1
        lines.push(`  await page.screenshot({ path: 'screenshots/step-${shot}.png', fullPage: true })`)
        break
      case 'record':
        lines.push(`  // video capture handled by Playwright config (video: 'on')`)
        break
      case 'note':
        lines.push(`  // ${s.note}`)
        break
    }
  }
  lines.push(`})`)
  lines.push(``)
  return lines.join('\n')
}

export const PLAYWRIGHT_CONFIG_HINT = `// playwright.config.ts (add this)
// import { defineConfig } from '@playwright/test'
// export default defineConfig({
//   use: {
//     headless: false,          // watch the agent work
//     video: 'on',              // record every run
//     screenshot: 'only-on-failure',
//   },
// })`
