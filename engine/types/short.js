export const SHORT_TYPE = {
  id: 'short',
  label: 'Vertical Short',
  minSec: 15,
  maxSec: 30,
  defaultSec: 22,
  defaultFormat: '9:16',
  pacing: 'punchy',
  voiceRate: 1.1,
  gapSec: 0.2,
  hookMaxSec: 1.5,
  captionSize: 'large',
  minProductFootageRatio: 0.0,
  structure: ['hook-1.5s', 'one-idea', 'cta'],
}

export function checkShortInputs(spec = {}) {
  const missing = []
  if (!spec.idea) missing.push('core idea (--idea)')
  return missing
}

export function buildShortScenes(brief, { hooks = [], cta = '' } = {}) {
  const t = brief.idea || 'this workflow'
  const hook = hooks[0] || `Stop wasting time on ${t}.`
  return [
    {
      role: 'Hook',
      goal: 'Hook in 1.5s: punchy visual and claim',
      shot: 'kinetic-headline',
      visualType: 'text-mask',
      text: hook.split(/\s+/).slice(0, 7).join(' ') + '.',
      visual: '1.5s punchy hook',
      duration: 2.5,
    },
    {
      role: 'Point',
      goal: 'One idea: deliver the single core insight clearly',
      shot: brief.isDemo ? 'full-bleed-ui' : 'split',
      visualType: 'kinetic-headline',
      text: `Focus on one repeatable step for ${t} instead of ten disconnected tools.`,
      visual: 'one clear idea',
      duration: 11.0,
    },
    {
      role: 'CTA',
      goal: 'CTA: quick close',
      shot: 'device-frame',
      visualType: 'text-mask',
      text: cta || `Save this and test ${t} today.`,
      visual: 'short CTA',
      duration: 6.5,
    },
  ]
}
