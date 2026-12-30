export const LAUNCH_TYPE = {
  id: 'launch',
  label: 'Product Launch',
  minSec: 30,
  maxSec: 45,
  defaultSec: 35,
  defaultFormat: '16:9',
  pacing: 'fast',
  voiceRate: 1.08,
  gapSec: 0.2,
  minProductFootageRatio: 0.5,
  structure: ['result-first', 'pain', 'product-reveal', 'moment-1', 'moment-2', 'moment-3', 'cta'],
}

export function checkLaunchInputs(spec = {}) {
  const missing = []
  if (!spec.idea && !spec.url && !spec.repo) missing.push('product name/idea (--idea)')
  return missing
}

export function buildLaunchScenes(brief, { hooks = [], cta = '' } = {}) {
  const t = brief.idea || 'this product'
  const hook = hooks[0] || `${t} turns hours of manual work into one clean run.`
  return [
    {
      role: 'Hook',
      goal: 'Result first: show the finished outcome immediately',
      shot: brief.isDemo ? 'full-bleed-ui' : 'kinetic-headline',
      visualType: 'text-mask',
      text: hook,
      visual: `${t} finished result first`,
      duration: 4.0,
    },
    {
      role: 'Setup',
      goal: 'Pain: name the exact friction people hit today',
      shot: 'split',
      visualType: 'kinetic-headline',
      text: `Most teams still stitch ${t} workflows together by hand and lose half a day.`,
      visual: 'manual friction pain point',
      duration: 5.0,
    },
    {
      role: 'Reveal',
      goal: 'Product reveal: introduce the product cleanly',
      shot: brief.isDemo ? 'device-frame' : 'kinetic-headline',
      visualType: 'text-mask',
      text: `Meet ${t}. One workspace built to ship the whole flow in seconds.`,
      visual: `${t} product reveal`,
      duration: 5.0,
    },
    {
      role: 'Moment',
      goal: 'Moment 1: first core capability in action',
      shot: brief.isDemo ? 'zoom-to-element' : 'split',
      visualType: 'kinetic-headline',
      text: `First, pick your target input and let ${t} map the structure automatically.`,
      visual: 'moment 1 input',
      duration: 5.5,
    },
    {
      role: 'Moment',
      goal: 'Moment 2: live execution or transformation',
      shot: brief.isDemo ? 'cursor-follow' : 'device-frame',
      visualType: 'kinetic-headline',
      text: `Second, watch the pipeline run live with zero manual handoffs.`,
      visual: 'moment 2 execution',
      duration: 5.5,
    },
    {
      role: 'Moment',
      goal: 'Moment 3: verified output ready to ship',
      shot: brief.isDemo ? 'full-bleed-ui' : 'split',
      visualType: 'kinetic-headline',
      text: `Third, inspect the verified output and export it ready for production.`,
      visual: 'moment 3 verified output',
      duration: 5.0,
    },
    {
      role: 'CTA',
      goal: 'CTA: single clear next action',
      shot: 'kinetic-headline',
      visualType: 'text-mask',
      text: cta || `Try ${t} in your own repo today.`,
      visual: 'clear call to action',
      duration: 4.5,
    },
  ]
}
