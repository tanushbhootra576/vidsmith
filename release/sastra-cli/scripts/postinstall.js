// Post-install: ensure Playwright browsers are available
import { execSync } from 'node:child_process'
import { platform } from 'node:process'

console.log('🔧 Sastra post-install: checking Playwright browsers...')

try {
  if (platform === 'win32') {
    console.log('   Windows detected — using system Edge/Chrome (no download needed)')
    process.exit(0)
  }
  execSync('npx playwright install chromium', { stdio: 'inherit', timeout: 180000 })
  console.log('   ✅ Chromium ready')
} catch (e) {
  console.warn('   ⚠️  Could not install Chromium automatically.')
  console.warn('   Run manually: npx playwright install chromium')
  console.warn('   Or on Windows, it will use your installed Edge/Chrome.')
}