export const FEATURE_TYPE = {
  id: 'feature',
  label: 'Feature Spotlight',
  minSec: 20,
  maxSec: 40,
  defaultSec: 30,
  defaultFormat: '16:9',
  pacing: 'focused',
  voiceRate: 1.04,
  gapSec: 0.25,
  minProductFootageRatio: 0.5,
  structure: ['old-way', 'new-feature-live', 'payoff'],
}

export function checkFeatureInputs(spec = {}) {
  const missing = []
  if (!spec.idea) missing.push('feature description (--idea)')
  if (spec.requireProduct && !spec.url && !(Array.isArray(spec.liveCommands) && spec.liveCommands.length)) {
    missing.push('live app URL (--url) or terminal commands for the feature demo')
  }
  return missing
}

export function buildFeatureScenes(brief, { cta = '' } = {}) {
  const t = brief.idea || 'this feature'
  return [
    {
      role: 'Setup',
      goal: 'Old way: show the slow manual workaround being replaced',
      shot: 'split',
      visualType: 'kinetic-headline',
      text: `Before this update, handling ${t} meant jumping across tabs and repeating steps.`,
      visual: 'old manual workflow',
      duration: 7.5,
    },
    {
      role: 'Point',
      goal: 'The one new feature live: zoomed UI showing the feature in action',
      shot: 'zoom-to-element',
      visualType: 'text-mask',
      text: `Now ${t} runs in a single click right inside the main workspace.`,
      visual: 'zoomed UI showing new feature live',
      camera: { type: 'zoom-to-element', scale: 1.45, easing: 'easeInOut' },
      duration: 11.0,
    },
    {
      role: 'Payoff',
      goal: 'Payoff: concrete time saved and immediate next step',
      shot: brief.isDemo ? 'full-bleed-ui' : 'device-frame',
      visualType: 'kinetic-headline',
      text: cta || `Less busywork, cleaner output, and it is live today.`,
      visual: 'payoff result',
      duration: 7.5,
    },
  ]
}
