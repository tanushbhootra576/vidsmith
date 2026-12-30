export const WEBPAGE_TYPE = {
  id: 'webpage',
  label: 'Webpage Video',
  minSec: 15,
  maxSec: 150,
  defaultSec: 36,
  defaultFormat: '16:9',
  pacing: 'brisk',
  voiceRate: 1.04,
  gapSec: 0.22,
  minProductFootageRatio: 0.6,
  structure: ['hero', 'feature-sections', 'proof', 'cta'],
}

export function checkWebpageInputs(spec = {}) {
  const missing = []
  const hasSource = Boolean(
    (spec.page && Array.isArray(spec.page.sections) && spec.page.sections.length) ||
    spec.html || spec.pageUrl || spec.url || spec.repo ||
    (typeof spec.page === 'string' && spec.page) ||
    Object.keys(spec.pageContent || {}).length
  )
  if (!spec.idea && !hasSource) {
    missing.push('a page source (--html FILE, --url URL, --page value) or an idea (--idea "...") to generate a webpage')
  }
  return missing
}

export function buildWebpageScenes(brief = {}, deps = {}) {
  // Webpage mode normally builds scenes from captured sections in engine/page.js.
  // If someone calls the generic script builder with mode=webpage, fall back to launch structure.
  return typeof deps.buildLaunchScenes === 'function' ? deps.buildLaunchScenes(brief, deps) : []
}
