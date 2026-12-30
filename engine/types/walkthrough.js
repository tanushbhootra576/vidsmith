export const WALKTHROUGH_TYPE = {
  id: 'walkthrough',
  label: 'Product Walkthrough',
  minSec: 60,
  maxSec: 240,
  defaultSec: 90,
  defaultFormat: '16:9',
  pacing: 'calm',
  voiceRate: 0.94,
  gapSec: 0.4,
  chapters: true,
  stepLabels: true,
  minProductFootageRatio: 0.5,
  structure: ['overview', 'step-1', 'step-2', 'step-3', 'summary'],
}

export function checkWalkthroughInputs(spec = {}) {
  const missing = []
  if (!spec.idea) missing.push('app name/idea (--idea)')
  if (spec.requireProduct && !spec.url && !(Array.isArray(spec.steps) && spec.steps.length)) {
    missing.push('live app URL (--url) or walkthrough steps (--steps) for the continuous user journey')
  }
  return missing
}

export function buildWalkthroughScenes(brief, { cta = '' } = {}) {
  const t = brief.idea || 'this app'
  return [
    {
      role: 'Hook',
      step: '01 · Overview',
      eyebrow: '01 · OVERVIEW',
      goal: 'Chapter 1: introduce the continuous user journey',
      shot: brief.isDemo ? 'full-bleed-ui' : 'kinetic-headline',
      visualType: 'text-mask',
      text: `Let us walk through ${t} from start to finish in one continuous flow. You will see how each stage connects without switching tools.`,
      visual: 'workspace overview',
      duration: 12,
    },
    {
      role: 'Setup',
      step: '02 · Start & Configure',
      eyebrow: '02 · CONFIGURE',
      goal: 'Chapter 2: open the workspace and set starting inputs',
      shot: 'cursor-follow',
      visualType: 'kinetic-headline',
      text: `First, open the main workspace and choose your starting configuration. Pick the target mode, format, and voice options that match your project.`,
      visual: 'step 1 configure inputs',
      duration: 14,
    },
    {
      role: 'Point',
      step: '03 · Preview Storyboard',
      eyebrow: '03 · STORYBOARD',
      goal: 'Chapter 3: inspect the generated scenes and evidence',
      shot: 'split',
      visualType: 'kinetic-headline',
      text: `Next, review the generated storyboard scenes. Each card links directly to a real file, screen capture, or command so nothing is invented.`,
      visual: 'step 2 review storyboard',
      duration: 14,
    },
    {
      role: 'Point',
      step: '04 · Run Workflow',
      eyebrow: '04 · EXECUTE',
      goal: 'Chapter 4: run the core action calmly and follow focus',
      shot: 'zoom-to-element',
      visualType: 'kinetic-headline',
      text: `Now trigger the primary action and watch each stage update in real time. The capture engine tracks every focus point automatically.`,
      visual: 'step 3 execute workflow',
      duration: 14,
    },
    {
      role: 'Payoff',
      step: '05 · Inspect Result',
      eyebrow: '05 · INSPECT',
      goal: 'Chapter 5: inspect the finished output',
      shot: 'device-frame',
      visualType: 'kinetic-headline',
      text: `Once rendering finishes, review the final video, captions, and loudness report in one view before exporting to share.`,
      visual: 'step 4 inspect output',
      duration: 12,
    },
    {
      role: 'Point',
      step: '06 · Critique & Polish',
      eyebrow: '06 · CRITIQUE',
      goal: 'Chapter 6: run editorial critique and apply targeted fixes',
      shot: 'full-bleed-ui',
      visualType: 'text-mask',
      text: `Run the automated critique pass to sample frames every second, catch pacing or framing issues, and apply fixes to the storyboard.`,
      visual: 'step 5 critique pass',
      duration: 12,
    },
    {
      role: 'Point',
      step: '07 · Review Timeline',
      eyebrow: '07 · REVIEW',
      goal: 'Chapter 7: fine-tune scenes in the interactive review timeline',
      shot: 'split',
      visualType: 'kinetic-headline',
      text: `In the review timeline, you can reorder cards, swap shot types, or replace a single clip and regenerate only that scene.`,
      visual: 'step 6 review timeline',
      duration: 12,
    },
    {
      role: 'CTA',
      step: '08 · Next Steps',
      eyebrow: '08 · NEXT STEPS',
      goal: 'Chapter 8: calm wrap-up and next step',
      shot: 'kinetic-headline',
      visualType: 'text-mask',
      text: cta || `That is the full ${t} journey from setup to verified export. Open the docs or run it in your own workspace today.`,
      visual: 'walkthrough wrap-up',
      duration: 12,
    },
  ]
}
