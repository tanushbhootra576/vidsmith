export const TUTORIAL_TYPE = {
  id: 'tutorial',
  label: 'Step-by-Step Tutorial',
  minSec: 60,
  maxSec: 300,
  defaultSec: 90,
  defaultFormat: '16:9',
  pacing: 'calm',
  voiceRate: 0.95,
  gapSec: 0.35,
  minProductFootageRatio: 0.0,
  structure: ['goal', 'step-1-cmd', 'step-2-cmd', 'result', 'common-mistake'],
}

export function checkTutorialInputs(spec = {}) {
  const missing = []
  if (!spec.idea) missing.push('tutorial topic (--idea)')
  if (spec.requireProduct && !(Array.isArray(spec.commands) && spec.commands.length) && !(Array.isArray(spec.liveCommands) && spec.liveCommands.length) && !spec.url) {
    missing.push('real commands (--commands) or live app URL (--url) for tutorial steps')
  }
  return missing
}

export function buildTutorialScenes(brief, { cta = '' } = {}) {
  const t = brief.idea || 'this tool'
  const cmds = Array.isArray(brief.commands) ? brief.commands : []
  const step1 = {
    role: 'Setup',
    step: 'Step 1',
    eyebrow: 'STEP 1 · INSTALL',
    goal: 'Step 1: run the initial command',
    shot: cmds[0] ? 'terminal' : 'split',
    visualType: cmds[0] ? 'terminal' : 'kinetic-headline',
    text: cmds[0] ? `Step one: run ${cmds[0]} in your project terminal.` : `Step one: open your terminal and initialize ${t} in your workspace.`,
    visual: 'step 1 terminal command',
    ...(cmds[0] ? { liveCommands: [cmds[0]] } : {}),
    duration: 18,
  }
  const step2 = {
    role: 'Point',
    step: 'Step 2',
    eyebrow: 'STEP 2 · RUN',
    goal: 'Step 2: execute the main command and verify output',
    shot: cmds[1] ? 'terminal' : 'zoom-to-element',
    visualType: cmds[1] ? 'terminal' : 'kinetic-headline',
    text: cmds[1] ? `Step two: run ${cmds[1]} to generate the output.` : `Step two: pass your input and run the build command.`,
    visual: 'step 2 run command',
    ...(cmds[1] ? { liveCommands: [cmds[1]] } : {}),
    duration: 20,
  }
  return [
    {
      role: 'Hook',
      step: 'Goal',
      eyebrow: 'GOAL',
      goal: 'Goal: state exactly what the viewer will build',
      shot: 'kinetic-headline',
      visualType: 'text-mask',
      text: `In this tutorial, you will set up and run ${t} from scratch.`,
      visual: 'tutorial goal',
      duration: 12,
    },
    step1,
    step2,
    {
      role: 'Payoff',
      step: 'Result',
      eyebrow: 'RESULT',
      goal: 'Result: show the verified working output',
      shot: brief.isDemo ? 'full-bleed-ui' : 'device-frame',
      visualType: 'kinetic-headline',
      text: `You now have a working ${t} output verified end to end.`,
      visual: 'verified result',
      duration: 18,
    },
    {
      role: 'CTA',
      step: 'Common Mistake',
      eyebrow: 'WATCH OUT',
      goal: 'Common mistake: warn about the most frequent pitfall',
      shot: 'split',
      visualType: 'text-mask',
      text: cta || `Common mistake: skipping input validation before running. Fix that first and it works every time.`,
      visual: 'common mistake warning',
      duration: 16,
    },
  ]
}
