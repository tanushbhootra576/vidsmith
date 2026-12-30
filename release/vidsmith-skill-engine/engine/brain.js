// Vidsmith brain - offline script engine.
// No API keys needed. Structure mirrors src/lib/viral.ts so results match the web app.
import { VIDEO_TYPES, getVideoType } from './types/index.js'
import { enforceTransitionCap } from './motion.js'

export const THEMES = [
  { id: 'editorial-light', name: 'Editorial Light', bg: '#f6f5f0', fg: '#161614', accent: '#1d4ed8', muted: '#6b6a64', surface: '#ffffff', border: 'rgba(22,22,20,0.12)' },
  { id: 'clean-dark', name: 'Clean Dark', bg: '#121215', fg: '#f4f4f5', accent: '#3b82f6', muted: '#91919c', surface: '#1a1a1f', border: 'rgba(255,255,255,0.12)' },
  { id: 'warm-paper', name: 'Warm Paper', bg: '#f2ece1', fg: '#201b16', accent: '#b45309', muted: '#75685a', surface: '#faf7f2', border: 'rgba(32,27,22,0.12)' },
  { id: 'forest-ink', name: 'Forest Ink', bg: '#0f241c', fg: '#eef5f0', accent: '#34d399', muted: '#89a799', surface: '#153026', border: 'rgba(238,245,240,0.14)' },
  { id: 'slate-blue', name: 'Slate Blue', bg: '#0f172a', fg: '#f8fafc', accent: '#38bdf8', muted: '#94a3b8', surface: '#1e293b', border: 'rgba(248,250,252,0.14)' },
  { id: 'charcoal', name: 'Charcoal', bg: '#16161c', fg: '#f4f4f5', accent: '#e4e4e7', muted: '#8b8b96', surface: '#1e1e26', border: 'rgba(255,255,255,0.12)' },
  { id: 'ink-paper', name: 'Ink Paper', bg: '#f2ede3', fg: '#171512', accent: '#c63c1f', muted: '#6d665b', surface: '#fbf8f1', border: 'rgba(23,21,18,0.16)' },
  { id: 'brutal-signal', name: 'Brutal Signal', bg: '#f4f0e6', fg: '#0c0c0c', accent: '#ff4d00', muted: '#4a463f', surface: '#fffdf7', border: 'rgba(12,12,12,0.9)' },
  { id: 'midnight-phosphor', name: 'Midnight Phosphor', bg: '#07100c', fg: '#d8ffe0', accent: '#45f08a', muted: '#7fa88c', surface: '#0d1a13', border: 'rgba(69,240,138,0.28)' },
  { id: 'swiss-red', name: 'Swiss Red', bg: '#f7f7f4', fg: '#101010', accent: '#e1261c', muted: '#6b6b6b', surface: '#ffffff', border: 'rgba(16,16,16,0.18)' },
  { id: 'neon-dusk', name: 'Neon Dusk', bg: '#0d081b', fg: '#f4edff', accent: '#ff4fd8', muted: '#a79bc4', surface: '#1a1233', border: 'rgba(255,79,216,0.3)' },
  { id: 'warm-zine', name: 'Warm Zine', bg: '#efe3cc', fg: '#2a2015', accent: '#0f766e', muted: '#7a6a56', surface: '#fbf4e3', border: 'rgba(42,32,21,0.18)' },
  { id: 'deep-blueprint', name: 'Deep Blueprint', bg: '#081826', fg: '#d9f3ff', accent: '#34d3c8', muted: '#7fa3b8', surface: '#0d2435', border: 'rgba(217,243,255,0.2)' },
  { id: 'solar-plum', name: 'Solar Plum', bg: '#180d12', fg: '#ffeeda', accent: '#ff9f1c', muted: '#b79a8f', surface: '#24141b', border: 'rgba(255,238,218,0.18)' },
  { id: 'mono-cinema', name: 'Mono Cinema', bg: '#0b0b0c', fg: '#f5f2ea', accent: '#e8c547', muted: '#a6a29a', surface: '#151518', border: 'rgba(245,242,234,0.18)' },
  { id: 'cobalt-cream', name: 'Cobalt Cream', bg: '#e8f1f8', fg: '#10233b', accent: '#ff5a36', muted: '#5f7286', surface: '#ffffff', border: 'rgba(16,35,59,0.16)' },
  { id: 'none', name: 'None (Raw)', bg: '#000000', fg: '#ffffff', accent: '#ffffff', muted: '#a1a1aa', surface: '#000000', border: 'transparent' },
]
export const themeById = (id, custom) => {
  if (id === 'custom' && custom && typeof custom === 'object') {
    return { ...THEMES[0], ...custom, id: 'custom', name: 'Custom' }
  }
  return THEMES.find((t) => t.id === id) || THEMES[0]
}

export const VOICES = [
  { id: 'aarav', name: 'Aarav', gender: 'Male', accent: 'in', accentLabel: 'Indian English', edgeVoice: 'en-IN-PrabhatNeural', edgeRate: '+6%', edgePitch: '+0Hz', label: 'Warm Indian Storyteller', pitch: 1.0, rate: 1.04, bestFor: 'Product demos, stories, explainers' },
  { id: 'vikram', name: 'Vikram', gender: 'Male', accent: 'in', accentLabel: 'Indian English', edgeVoice: 'en-IN-PrabhatNeural', edgeRate: '+6%', edgePitch: '+0Hz', label: 'Crisp Indian Creator', pitch: 1.0, rate: 1.06, bestFor: 'Tech reels, fast tips, developer demos' },
  { id: 'priya', name: 'Priya', gender: 'Female', accent: 'in', accentLabel: 'Indian English', edgeVoice: 'en-IN-NeerjaExpressiveNeural', edgeRate: '+0%', edgePitch: '+0Hz', label: 'Expressive Indian Narrator', pitch: 1.0, rate: 1.0, bestFor: 'Product demos, stories, lifestyle' },
  { id: 'meera', name: 'Meera', gender: 'Female', accent: 'in', accentLabel: 'Indian English', edgeVoice: 'en-IN-NeerjaNeural', edgeRate: '-3%', edgePitch: '+0Hz', label: 'Calm Indian Explainer', pitch: 0.95, rate: 0.95, bestFor: 'Walkthroughs, tutorials, calm narration' },
  { id: 'ryan', name: 'Ryan', gender: 'Male', accent: 'us', accentLabel: 'US English', edgeVoice: 'en-US-AndrewMultilingualNeural', edgeRate: '+0%', edgePitch: '+0Hz', label: 'Warm US Explainer', pitch: 0.95, rate: 1.0, bestFor: 'Tutorials, explainers' },
  { id: 'kabir', name: 'Kabir', gender: 'Male', accent: 'us', accentLabel: 'US English', edgeVoice: 'en-US-BrianMultilingualNeural', edgeRate: '+4%', edgePitch: '+0Hz', label: 'Casual US Creator', pitch: 1.04, rate: 1.08, bestFor: 'Motivation, quick tips' },
  { id: 'zara', name: 'Zara', gender: 'Female', accent: 'us', accentLabel: 'US English', edgeVoice: 'en-US-AvaMultilingualNeural', edgeRate: '+2%', edgePitch: '+0Hz', label: 'Expressive US Creator', pitch: 1.05, rate: 1.05, bestFor: 'Hooks, opinions, demos' },
  { id: 'emma', name: 'Emma', gender: 'Female', accent: 'us', accentLabel: 'US English', edgeVoice: 'en-US-EmmaMultilingualNeural', edgeRate: '+0%', edgePitch: '+0Hz', label: 'Clear US Narrator', pitch: 1.0, rate: 1.0, bestFor: 'Clear walkthroughs, product tours' },
  { id: 'oliver', name: 'Oliver', gender: 'Male', accent: 'uk', accentLabel: 'UK English', edgeVoice: 'en-GB-OliverNeural', edgeRate: '+0%', edgePitch: '+0Hz', label: 'Crisp UK Presenter', pitch: 0.96, rate: 1.0, bestFor: 'Editorial, documentary, B2B' },
  { id: 'hollie', name: 'Hollie', gender: 'Female', accent: 'uk', accentLabel: 'UK English', edgeVoice: 'en-GB-HollieNeural', edgeRate: '+0%', edgePitch: '+0Hz', label: 'Warm UK Presenter', pitch: 1.0, rate: 1.0, bestFor: 'Editorial, stories, narration' },
]

const EMOJI_RULES = [
  [/money|rich|earn|business|startup|sales|profit/i, '💸'],
  [/health|fit|gym|doctor|yoga|weight|diet/i, '🏋️'],
  [/food|eat|recipe|cook|taste/i, '🍔'],
  [/tech|code|ai|software|phone|laptop|app/i, '💻'],
  [/love|relationship|marriage|date/i, '❤️'],
  [/travel|trip|flight|beach|mountain/i, '✈️'],
  [/study|school|exam|learn|student/i, '📚'],
  [/game|gaming/i, '🎮'],
  [/music|song/i, '🎵'],
  [/home|house/i, '🏠'],
  [/car|drive/i, '🚗'],
  [/fashion|style|beauty/i, '👗'],
  [/pet|dog|cat/i, '🐶'],
  [/science|space/i, '🔬'],
  [/history|war|ancient/i, '🏛️'],
  [/horror|ghost|scary/i, '👻'],
]
export function emojiFor(visual, fallback = '🎬') {
  for (const [re, e] of EMOJI_RULES) if (re.test(visual || '')) return e
  return fallback
}

export function uid() { return Math.random().toString(36).slice(2, 10) }
export function estimateSeconds(text, rate = 1) {
  const words = String(text || '').trim().split(/\s+/).filter(Boolean).length
  return Math.max(1.2, (words / 150) * 60 / Math.max(0.5, rate))
}
function shortHeadline(text, maxWords = 6) {
  const cleaned = String(text || '').replace(/\s+/g, ' ').trim()
  const firstClause = (cleaned.split(/[.!?]+/)[0] || cleaned).trim()
  const allWords = firstClause.split(/\s+/).filter(Boolean)
  const dangling = new Set(['a', 'an', 'the', 'in', 'on', 'at', 'by', 'for', 'to', 'of', 'or', 'and', 'with', 'from', 'as'])
  let words = allWords
  if (allWords.length > maxWords) {
    const commaParts = firstClause.split(/\s*[,;:]\s*/).filter(Boolean)
    if (commaParts.length > 1) {
      const head = commaParts[0].split(/\s+/).filter(Boolean)
      if (head.length >= 3 && head.length <= maxWords) words = head
    }
  }
  if (words === allWords && allWords.length > maxWords) {
    words = allWords.slice(0, maxWords)
    if (words.length > 3) {
      const prep = new Set(['for', 'with', 'to', 'of', 'in', 'on', 'at', 'by', 'from', 'as', 'and', 'or'])
      const prev = words[words.length - 2].toLowerCase().replace(/[^a-z]/g, '')
      if (prep.has(prev)) words = words.slice(0, -2)
    }
  }
  while (words.length > 2 && dangling.has(words[words.length - 1].toLowerCase().replace(/[^a-z]/g, ''))) {
    words = words.slice(0, -1)
  }
  return words.join(' ').replace(/[,:;—-]+$/, '').trim()
}
const topicOf = (idea) => {
  const t = String(idea || '').trim().replace(/\s+/g, ' ')
  return t.length > 90 ? t.slice(0, 90).trim() : t || 'this idea'
}

export function buildHooks(brief) {
  const t = topicOf(brief.idea), aud = brief.audience || 'most people'
  if (brief.isDemo) {
    return [
      `Why juggle five tools for ${t} when one screen does it all?`,
      `Watch ${t} go from zero to finished output in under thirty seconds.`,
      `Most tools make ${t} painful. Here is the faster way.`,
      `This is ${t}, built to cut out the busywork completely.`,
    ]
  }
  return [
    `Almost everyone gets ${t} backwards. Here is the fix in thirty seconds.`,
    `Three things about ${t} nobody tells ${aud} until it is too late.`,
    `I tested ${t} for a week straight. Here is what actually worked.`,
    `Forget the old advice on ${t}. Try this instead.`,
    `Here is the fastest way to level up ${t} without burning out.`,
    `One simple shift changed how I handle ${t} every single day.`,
  ]
}

export function generateDirections(brief) {
  const t = topicOf(brief.idea)
  return [
    {
      id: 'launch-split',
      title: '1. Beat-Locked Product Launch (Split-Screen)',
      mode: 'launch',
      layout: 'split',
      transition: 'halftone',
      music: 'beat',
      bpm: 120,
      hook: `Why juggle five tools for ${t} when one command does it all?`,
      outline: 'Hook -> Split-screen live UI + checklist bullets -> Architecture diagram -> GitHub CTA',
    },
    {
      id: 'hackathon-proof',
      title: '2. Continuous-Take Hackathon Pitch (Live Input -> Result)',
      mode: 'hackathon',
      layout: 'split',
      transition: 'zoom-morph',
      music: 'off',
      bpm: 120,
      hook: `Most tools stall on ${t}. Watch it solve a real query live.`,
      outline: 'Problem -> Live typing/upload -> Spotlight on output -> Stat card -> Repo CTA',
    },
    {
      id: 'tutorial-walkthrough',
      title: '3. Full-Bleed Step-by-Step Tutorial',
      mode: 'tutorial',
      layout: 'default',
      transition: 'pan-slide',
      music: 'off',
      bpm: 100,
      hook: `Here is how to set up and run ${t} in under a minute.`,
      outline: 'Goal -> Terminal install -> Live UI walkthrough -> Verify output -> Next steps',
    },
  ]
}

export function generatePlan(brief) {
  const t = topicOf(brief.idea), aud = brief.audience || 'your audience'
  const g = String(brief.goal || '').toLowerCase()
  return [
    { title: 'The hook (first 2 seconds)', detail: `Open cold on the strongest claim about ${t}. No intro. Promise a payoff at the end to hold ${aud} till the last second.` },
    { title: 'Pattern interrupt at ~40%', detail: 'Change angle, zoom, or question halfway through. Retention drops hardest in the middle.' },
    { title: 'One idea per scene', detail: 'Each scene = one spoken point, 6–12 seconds. If a line needs two breaths, split it.' },
    { title: 'Open loop → payoff', detail: 'Tease the answer in scene 1, pay it off second-last. Loops drive rewatches.' },
    { title: 'CTA matched to the goal', detail: g.includes('follow') ? 'End with a follow reason: "Follow for part 2 — tomorrow I test the extreme version."' : g.includes('save') ? 'End with a save reason: "Save this — you will need it next week."' : g.includes('share') ? 'End with a share trigger: "Send this to the one friend who needs it."' : g.includes('comment') ? 'End with a comment prompt — replies in the first 15 minutes boost reach.' : 'End with one clear action only. Never stack two CTAs.' },
    { title: `Posting pack for ${brief.platform || 'shorts'}`, detail: `Caption with a question, 3–5 niche hashtags, pin your own comment with the part-2 promise.` },
  ]
}

const mkScene = (role, text, visual, themeId = 'editorial-light') => ({ id: uid(), role, text, visual, themeId })

function ctaLine(brief) {
  const g = String(brief.goal || '').toLowerCase()
  if (g.includes('save')) return 'Save this clip so you have it when you need it next week.'
  if (g.includes('share') || g.includes('send')) return 'Send this to someone on your team who needs to see it.'
  if (g.includes('comment')) return 'Drop your question below and I will answer it in the next clip.'
  return 'Follow for the next walkthrough, or try it in your own repo today.'
}

function hashPick(str, n) {
  let h = 0
  for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) >>> 0
  return h % n
}

const VISUAL_SEQUENCES = [
  ['text-mask', 'compare', 'diagram', 'stat', 'checklist', 'terminal'],
  ['checklist', 'diagram', 'compare', 'text-mask', 'stat', 'terminal'],
  ['terminal', 'compare', 'stat', 'diagram', 'checklist', 'text-mask'],
]

function extractConceptNodes(text, idea) {
  const stop = new Set(['about', 'after', 'before', 'could', 'every', 'first', 'found', 'other', 'should', 'their', 'there', 'these', 'those', 'through', 'under', 'where', 'which', 'while', 'would', 'without', 'around', 'using', 'into', 'from', 'with', 'that', 'this', 'your', 'just', 'more', 'most', 'then', 'than', 'when', 'what', 'here', 'work', 'works', 'make', 'makes'])
  const raw = `${text || ''} ${idea || ''}`
    .replace(/[^a-zA-Z0-9\s-]/g, ' ')
    .split(/\s+/)
    .map((w) => w.trim())
    .filter((w) => w.length >= 4 && !stop.has(w.toLowerCase()))
  const uniq = []
  for (const w of raw) {
    const label = w.charAt(0).toUpperCase() + w.slice(1)
    if (!uniq.some((u) => u.toLowerCase() === label.toLowerCase())) uniq.push(label)
    if (uniq.length >= 4) break
  }
  while (uniq.length < 4 && uniq.length >= 3) uniq.push('Output')
  return uniq
}

export const SHOT_TYPES = [
  'full-bleed-ui',
  'zoom-to-element',
  'cursor-follow',
  'kinetic-headline',
  'split',
  'device-frame',
  'terminal',
  'compare',
  'diagram',
  'stat',
  'checklist',
  'page-hero',
  'page-scroll',
  'page-zoom',
  'page-pan',
]

export const EVIDENCE_KINDS = ['repo-file', 'captured-screen', 'user-input', 'terminal-output', 'page-section']

const PLACEHOLDER_RE = /\b(Vector DB|Manual setup & guesswork|Automated & repeatable|Verified on first run|Scanning environment and policies|Zero manual stitching)\b/i

function defaultShotForScene(sc, i, brief = {}) {
  if (sc.shot && SHOT_TYPES.includes(sc.shot)) return sc.shot
  if (sc.visualType === 'terminal' || (Array.isArray(sc.terminalLines) && sc.terminalLines.length)) return 'terminal'
  if (sc.visualType === 'compare' && (Array.isArray(sc.beforeItems) || sc.compare)) return 'compare'
  if (sc.visualType === 'diagram' && Array.isArray(sc.nodes) && sc.nodes.length >= 3) return 'diagram'
  if (sc.visualType === 'stat' && sc.stat) return 'stat'
  if (sc.visualType === 'checklist' && Array.isArray(sc.bullets) && sc.bullets.length) return 'checklist'
  if (brief.isDemo) {
    const demoShots = ['full-bleed-ui', 'zoom-to-element', 'cursor-follow', 'split', 'device-frame', 'kinetic-headline']
    return demoShots[i % demoShots.length]
  }
  const editorialShots = ['kinetic-headline', 'split', 'device-frame', 'kinetic-headline', 'split', 'kinetic-headline']
  return editorialShots[i % editorialShots.length]
}

function defaultEvidenceForScene(sc, brief = {}) {
  if (sc.evidence && typeof sc.evidence === 'object' && sc.evidence.kind && sc.evidence.source) {
    return sc.evidence
  }
  if (typeof sc.evidence === 'string' && sc.evidence.trim()) {
    return { kind: 'user-input', source: sc.evidence.trim() }
  }
  if (Array.isArray(sc.liveCommands) && sc.liveCommands.length) {
    return { kind: 'terminal-output', source: String(sc.liveCommands[0]) }
  }
  if (brief.url || brief.isDemo) {
    return { kind: 'captured-screen', source: String(brief.url || brief.displayUrl || 'app-capture') }
  }
  if (brief.repoFile) {
    return { kind: 'repo-file', source: String(brief.repoFile) }
  }
  return { kind: 'user-input', source: `brief.idea:${topicOf(brief.idea).slice(0, 40)}` }
}

function defaultCameraForShot(shot) {
  switch (shot) {
    case 'zoom-to-element': return { type: 'zoom-to-element', scale: 1.35, easing: 'easeInOut' }
    case 'cursor-follow': return { type: 'cursor-follow', scale: 1.25, easing: 'easeInOut' }
    case 'full-bleed-ui': return { type: 'zoom-in', scale: 1.06, easing: 'easeOut' }
    case 'device-frame': return { type: 'pan', scale: 1.04, easing: 'easeInOut' }
    case 'page-hero': return { type: 'zoom-out', scale: 1.06, easing: 'easeOut' }
    case 'page-scroll': return { type: 'scroll', scale: 1.02, easing: 'easeInOut' }
    case 'page-zoom': return { type: 'zoom-in', scale: 1.12, easing: 'easeInOut' }
    case 'page-pan': return { type: 'pan', scale: 1.08, easing: 'easeInOut' }
    default: return { type: 'static', scale: 1.0, easing: 'easeOut' }
  }
}

export function enrichScenesWithVisuals(scenes, brief = {}) {
  const t = topicOf(brief.idea || 'Vidsmith')
  const seq = VISUAL_SEQUENCES[hashPick(t, VISUAL_SEQUENCES.length)]
  const layouts = ['center', 'split-left', 'split-right', 'center', 'split-left', 'center']
  return scenes.map((sc, i) => {
    const next = { ...sc }
    const narration = String(next.narration || next.text || '').trim()
    next.narration = narration
    next.text = narration
    if (!brief.isDemo && !next.visualType) {
      next.visualType = seq[i % seq.length]
    }
    if (!next.cardLayout) {
      next.cardLayout = layouts[(i + hashPick(t, 3)) % layouts.length]
    }
    if (!next.headline && !next.onScreenText) {
      next.headline = shortHeadline(narration || t, 7)
    }
    next.onScreenText = String(next.onScreenText || next.headline || '').trim()
    next.headline = next.onScreenText

    const fallbackVisual = ['text-mask', 'kinetic-headline', 'split', 'device-frame'][i % 4]
    if (next.visualType === 'diagram' && (!Array.isArray(next.nodes) || !next.nodes.length)) {
      const extracted = extractConceptNodes(narration, t)
      if (extracted.length >= 3) next.nodes = extracted
      else next.visualType = fallbackVisual
    }
    if (next.visualType === 'compare') {
      const hasBefore = Array.isArray(next.beforeItems) && next.beforeItems.length > 0
      const hasAfter = Array.isArray(next.afterItems) && next.afterItems.length > 0
      const hasPair = next.compare && next.compare.before && next.compare.after
      if (!hasPair && !(hasBefore && hasAfter)) {
        next.visualType = fallbackVisual
      }
    }
    if (next.visualType === 'stat' && !next.stat) {
      const numMatch = String(narration || '').match(/\b(\d+)\b/)
      if (numMatch) {
        next.stat = { value: Number(numMatch[1]), suffix: '+', label: next.onScreenText || t }
      } else {
        next.visualType = fallbackVisual
      }
    }
    if (next.visualType === 'terminal') {
      const hasRealTerm = (Array.isArray(next.terminalLines) && next.terminalLines.length > 0)
        || (Array.isArray(next.commands) && next.commands.length > 0)
        || (Array.isArray(next.liveCommands) && next.liveCommands.length > 0)
        || (Array.isArray(next.terminal) && next.terminal.length > 0)
      if (!hasRealTerm) {
        next.visualType = fallbackVisual
      }
    }
    if (next.visualType === 'checklist' && (!Array.isArray(next.bullets) || !next.bullets.length)) {
      next.visualType = fallbackVisual
    }

    next.goal = String(next.goal || `${next.role || 'Scene'}: ${next.visual || next.onScreenText || t}`).trim()
    const keepPageShot = Boolean(next.shot && SHOT_TYPES.includes(next.shot) && (next.customImage || String(next.shot).startsWith('page-')))
    next.shot = keepPageShot ? next.shot : defaultShotForScene(next, i, brief)
    next.evidence = defaultEvidenceForScene(next, brief)
    next.camera = next.camera || defaultCameraForShot(next.shot)
    next.transition = next.transition || (i === 0 ? 'fade' : 'pan-slide')
    next.duration = Number(next.duration) > 0 ? Number(next.duration) : Number(estimateSeconds(narration, brief.rate || 1).toFixed(2))
    return next
  }).map((sc, i, arr) => {
    if (i > 0 && sc.shot === arr[i - 1].shot) {
      const pool = sc.customImage
        ? ['page-scroll', 'page-zoom', 'page-pan', 'page-hero']
        : brief.isDemo
          ? ['full-bleed-ui', 'zoom-to-element', 'cursor-follow', 'split', 'device-frame', 'kinetic-headline']
          : ['kinetic-headline', 'split', 'device-frame']
      const alt = pool.find((s) => s !== arr[i - 1].shot && (!arr[i + 1] || s !== arr[i + 1].shot)) || pool[(i + 1) % pool.length]
      return { ...sc, shot: alt, camera: defaultCameraForShot(alt) }
    }
    return sc
  })
}

export function createStoryboard(brief = {}, scenes = [], opts = {}) {
  const enriched = enforceTransitionCap(enrichScenesWithVisuals(scenes, brief), 2)
  return {
    version: 1,
    idea: String(brief.idea || '').trim(),
    mode: String(brief.mode || 'launch').toLowerCase(),
    format: normalizeFormat(opts.format || brief.format || '16:9'),
    quality: resolveQuality(opts.quality || brief.quality || '720p'),
    fps: Number(opts.fps) || 30,
    voice: String(opts.voice || 'auto'),
    targetDurationSec: Number(brief.lengthSec) || 45,
    brand: opts.brand || undefined,
    scenes: enriched.map((sc, i) => ({
      id: sc.id || `scene-${i + 1}`,
      role: sc.role || (i === 0 ? 'Hook' : i === enriched.length - 1 ? 'CTA' : 'Point'),
      goal: sc.goal,
      shot: sc.shot,
      evidence: sc.evidence,
      onScreenText: sc.onScreenText,
      narration: sc.narration,
      camera: sc.camera,
      transition: sc.transition,
      duration: sc.duration,
      visualType: sc.visualType,
      visual: sc.visual,
      headline: sc.headline,
      text: sc.text,
      themeId: sc.themeId,
      cardLayout: sc.cardLayout,
      ...(sc.nodes ? { nodes: sc.nodes } : {}),
      ...(sc.beforeItems ? { beforeItems: sc.beforeItems } : {}),
      ...(sc.afterItems ? { afterItems: sc.afterItems } : {}),
      ...(sc.compare ? { compare: sc.compare } : {}),
      ...(sc.stat ? { stat: sc.stat } : {}),
      ...(sc.bullets ? { bullets: sc.bullets } : {}),
      ...(sc.liveCommands ? { liveCommands: sc.liveCommands } : {}),
      ...(sc.terminalLines ? { terminalLines: sc.terminalLines } : {}),
      ...(sc.commands ? { commands: sc.commands } : {}),
      ...(sc.terminal ? { terminal: sc.terminal } : {}),
      ...(sc.step ? { step: sc.step } : {}),
      ...(sc.customImage ? { customImage: sc.customImage } : {}),
      ...(sc.pageMotion ? { pageMotion: sc.pageMotion } : {}),
      ...(sc.pageSection ? { pageSection: sc.pageSection } : {}),
      ...(sc.imageSeed ? { imageSeed: sc.imageSeed } : {}),
      ...(sc.accentColor ? { accentColor: sc.accentColor } : {}),
    })),
  }
}

export function validateStoryboard(storyboard, opts = {}) {
  const errors = []
  const warnings = []
  if (!storyboard || typeof storyboard !== 'object') {
    return { valid: false, errors: ['Storyboard must be a JSON object.'], warnings }
  }
  const scenes = Array.isArray(storyboard.scenes) ? storyboard.scenes : []
  if (!scenes.length) {
    errors.push('Storyboard has no scenes.')
    return { valid: false, errors, warnings }
  }
  const mode = String(storyboard.mode || opts.mode || '').toLowerCase()
  const isTerminalAllowed = (sc) => sc.shot === 'terminal' || sc.visualType === 'terminal'

  scenes.forEach((sc, idx) => {
    const label = `Scene ${idx + 1}`
    if (!sc.goal || typeof sc.goal !== 'string' || !sc.goal.trim()) {
      errors.push(`${label}: missing goal.`)
    }
    if (!sc.shot || typeof sc.shot !== 'string' || !SHOT_TYPES.includes(sc.shot)) {
      errors.push(`${label}: invalid or missing shot "${sc.shot || ''}".`)
    }
    const ev = sc.evidence
    const evValid = ev && typeof ev === 'object'
      ? (EVIDENCE_KINDS.includes(ev.kind) && typeof ev.source === 'string' && ev.source.trim().length > 0)
      : (typeof ev === 'string' && ev.trim().length > 0)
    if (!evValid) {
      errors.push(`${label}: missing evidence citing a repo file, captured screen, terminal output, or user input.`)
    }
    const narration = String(sc.narration || sc.text || '').trim()
    if (!narration) {
      errors.push(`${label}: missing narration.`)
    }
    const onScreen = String(sc.onScreenText || sc.headline || '').trim()
    if (onScreen === undefined || onScreen === null) {
      errors.push(`${label}: missing onScreenText.`)
    } else if (!isTerminalAllowed(sc)) {
      const wc = onScreen.split(/\s+/).filter(Boolean).length
      if (wc > 12) warnings.push(`${label}: onScreenText has ${wc} words (max 12 recommended).`)
    }
    if (!sc.camera) {
      errors.push(`${label}: missing camera.`)
    }
    if (!sc.transition || typeof sc.transition !== 'string') {
      errors.push(`${label}: missing transition.`)
    }
    if (!(Number(sc.duration) > 0)) {
      errors.push(`${label}: duration must be > 0.`)
    }

    const blob = JSON.stringify({
      onScreenText: onScreen,
      narration,
      nodes: sc.nodes,
      beforeItems: sc.beforeItems,
      afterItems: sc.afterItems,
      bullets: sc.bullets,
      terminalLines: sc.terminalLines,
    })
    if (PLACEHOLDER_RE.test(blob)) {
      errors.push(`${label}: contains placeholder text (${blob.match(PLACEHOLDER_RE)[0]}).`)
    }

    if (idx > 0 && scenes[idx - 1].shot && sc.shot === scenes[idx - 1].shot && !opts.allowRepeatedShots) {
      warnings.push(`${label}: repeats shot "${sc.shot}" from Scene ${idx}.`)
    }
  })

  if (mode === 'short' && storyboard.format && storyboard.format !== '9:16') {
    warnings.push(`Short mode expects 9:16 format (got ${storyboard.format}).`)
  }
  return { valid: errors.length === 0, errors, warnings }
}

export function generateCreativeBrief(brief = {}, repoContext = {}) {
  const t = topicOf(brief.idea)
  const audText = String(repoContext.audience || brief.audience || 'developers and product builders').trim()
  const audSource = repoContext.audienceSource || (repoContext.readmePath ? 'README.md' : 'user-spec')

  let extractedPain = ''
  if (repoContext.readmeText) {
    const lines = String(repoContext.readmeText).replace(/\r/g, '').split('\n')
    const whyIdx = lines.findIndex((l) => /^#{1,3}\s*(why|problem|pain|motivation)/i.test(l.trim()))
    if (whyIdx >= 0) {
      const body = lines.slice(whyIdx + 1, whyIdx + 8).find((l) => l.trim() && !l.trim().startsWith('#') && !l.trim().startsWith('|') && !l.trim().startsWith('<'))
      if (body) extractedPain = body.replace(/[*_`]/g, '').trim().slice(0, 180)
    }
  }

  const painText = String(
    repoContext.pain ||
    brief.pain ||
    extractedPain ||
    `Teams waste hours stitching ${t} workflows, captures, and exports by hand.`
  ).trim()
  const painSource = repoContext.painSource || (extractedPain ? 'README.md#Why' : (repoContext.readmePath ? 'README.md' : (brief.url ? `app:${brief.url}` : 'user-spec')))

  const promiseText = String(
    repoContext.promise ||
    repoContext.description ||
    brief.promise ||
    `${t} delivers the entire workflow from one verified spec in seconds.`
  ).trim()
  const promiseSource = repoContext.promiseSource || (repoContext.pkgPath ? 'package.json#description' : 'user-spec')

  const scriptNames = repoContext.scripts ? Object.keys(repoContext.scripts).slice(0, 4).join(', ') : ''
  const proofText = String(
    repoContext.proof ||
    (brief.url ? `Live running app at ${brief.url}` : '') ||
    (repoContext.testCount ? `${repoContext.testCount} automated tests passing` : '') ||
    (scriptNames ? `Runnable scripts (${scriptNames}) in ${repoContext.repoName || t}` : '') ||
    `Verified end-to-end execution in ${repoContext.repoName || t}`
  ).trim()
  const proofSource = repoContext.proofSource || (brief.url ? `app:${brief.url}` : (repoContext.pkgPath ? 'package.json#scripts' : 'repo-inspection'))

  return {
    idea: t,
    audience: { text: audText, source: audSource },
    pain: { text: painText, source: painSource },
    promise: { text: promiseText, source: promiseSource },
    proof: { text: proofText, source: proofSource },
  }
}

export function scoreStoryboardOption(storyboard, creativeBrief = null) {
  const scenes = Array.isArray(storyboard?.scenes) ? storyboard.scenes : []
  if (!scenes.length) return { clarity: 0, proof: 0, first3s: 0, overall: 0 }

  // Clarity: concise onScreenText (<= 9 words), clear goal per scene, clean narration
  let clarityPts = 0
  for (const sc of scenes) {
    const onW = String(sc.onScreenText || '').trim().split(/\s+/).filter(Boolean).length
    const narW = String(sc.narration || sc.text || '').trim().split(/\s+/).filter(Boolean).length
    if (onW > 0 && onW <= 9) clarityPts += 50
    else if (onW <= 14) clarityPts += 32
    else clarityPts += 15
    if (narW >= 5 && narW <= 26) clarityPts += 35
    else clarityPts += 15
    if (sc.goal && String(sc.goal).trim().length > 6) clarityPts += 15
  }
  const clarity = Math.max(0, Math.min(100, Math.round(clarityPts / scenes.length)))

  // Proof: % scenes citing real product/repo evidence + product shots
  const productShots = new Set(['full-bleed-ui', 'zoom-to-element', 'cursor-follow', 'split', 'device-frame', 'terminal', 'page-hero', 'page-scroll', 'page-zoom', 'page-pan'])
  let evPts = 0
  let prodDur = 0
  let totalDur = 0
  for (const sc of scenes) {
    const dur = Math.max(1, Number(sc.duration) || 4)
    totalDur += dur
    if (productShots.has(sc.shot)) prodDur += dur
    const kind = sc.evidence?.kind || ''
    if (kind === 'captured-screen' || kind === 'terminal-output' || kind === 'repo-file' || kind === 'page-section') evPts += 100
    else if (sc.evidence?.source) evPts += 65
  }
  const evAvg = evPts / scenes.length
  const prodRatio = (prodDur / Math.max(1, totalDur)) * 100
  const proofBonus = creativeBrief?.proof?.source ? 5 : 0
  const proof = Math.max(0, Math.min(100, Math.round(evAvg * 0.55 + Math.min(100, prodRatio * 1.2) * 0.45 + proofBonus)))

  // First 3 seconds: Scene 1 duration, punchy hook, and immediate visual proof
  const s1 = scenes[0]
  const s1Words = String(s1.narration || s1.text || '').trim().split(/\s+/).filter(Boolean).length
  const s1Dur = Number(s1.duration) || 4
  let first3s = 40
  if (s1Dur <= 4.5) first3s += 20
  else if (s1Dur <= 6.5) first3s += 10
  if (s1Words <= 14) first3s += 20
  else if (s1Words <= 20) first3s += 10
  if (productShots.has(s1.shot)) first3s += 20
  else if (s1.shot === 'kinetic-headline') first3s += 10
  first3s = Math.max(0, Math.min(100, first3s))

  const overall = Math.round(clarity * 0.35 + proof * 0.35 + first3s * 0.30)
  return { clarity, proof, first3s, overall }
}

export function generateStoryboardOptions(brief = {}, creativeBrief = null, opts = {}) {
  const cb = creativeBrief || generateCreativeBrief(brief, opts.repoContext || {})
  const t = topicOf(brief.idea)
  const hooks = [
    `Why juggle five tools for ${t} when one screen does it all?`,
    `Watch ${t} turn "${cb.pain.text.slice(0, 48).replace(/\.$/, '')}" into live proof in seconds.`,
    `Here is how to run ${t} end-to-end and verify every frame automatically.`,
  ]

  const specs = [
    {
      index: 1,
      id: 'result-first',
      title: '1. Result-First Launch (Hook -> Pain -> Reveal -> Proof -> CTA)',
      structure: 'result-first',
      hook: hooks[0],
      mode: brief.mode || 'launch',
      build: () => generateScript({ ...brief, mode: brief.mode || 'launch' }, hooks[0]),
    },
    {
      index: 2,
      id: 'problem-live-proof',
      title: '2. Problem -> Live Proof -> Metric Spotlight',
      structure: 'problem-live-proof',
      hook: hooks[1],
      mode: brief.mode || 'feature',
      build: () => [
        { role: 'Hook', goal: 'Name the exact friction immediately', shot: 'split', visualType: 'text-mask', text: hooks[1], onScreenText: `${t}: live proof`, visual: `${t} live proof`, duration: 4 },
        { role: 'Demo', goal: 'Show live input entering the product', shot: 'full-bleed-ui', visualType: 'text-mask', text: cb.promise.text, onScreenText: 'One verified workflow', visual: 'live workspace input', duration: 5.5 },
        { role: 'Moment', goal: 'Zoom into the generated output', shot: 'zoom-to-element', visualType: 'kinetic-headline', text: `Every scene pulls real evidence: ${cb.proof.text}.`, onScreenText: 'Real evidence cited', visual: 'output spotlight', duration: 5.5 },
        { role: 'Payoff', goal: 'Contrast manual friction vs verified speed', shot: 'device-frame', visualType: 'stats', text: `${cb.audience.text} ship faster with verified quality gates on every render.`, onScreenText: 'Verified workflow speed', visual: 'verified speed', duration: 5 },
        { role: 'CTA', goal: 'Clear next step', shot: 'split', visualType: 'text-mask', text: ctaLine(brief), onScreenText: `Try ${t} today`, visual: 'closing call to action', duration: 4 },
      ],
    },
    {
      index: 3,
      id: 'step-by-step',
      title: '3. Step-by-Step Walkthrough (Setup -> Execute -> Verify)',
      structure: 'step-by-step',
      hook: hooks[2],
      mode: brief.mode || 'walkthrough',
      build: () => [
        { role: 'Hook', goal: 'Promise a clear end-to-end walkthrough', shot: 'full-bleed-ui', visualType: 'text-mask', text: hooks[2], onScreenText: `Inside ${t}`, visual: 'walkthrough overview', duration: 4.5 },
        { role: 'Setup', goal: 'Step 1: inspect inputs and creative brief', shot: 'cursor-follow', visualType: 'kinetic-headline', text: `Step one: ${t} reads your repo and locks the target audience and proof.`, onScreenText: '01 · Inspect repo', visual: 'step 1 inspect', duration: 5.5 },
        { role: 'Point', goal: 'Step 2: capture and compose scenes', shot: 'split', visualType: 'diagram', text: `Step two: capture live UI at 2x resolution and align cuts to the beat.`, onScreenText: '02 · Capture & compose', visual: 'step 2 compose', duration: 5.5 },
        { role: 'Payoff', goal: 'Step 3: run automated quality gates', shot: 'zoom-to-element', visualType: 'text-mask', text: `Step three: verify loudness, framing, and zero static holds before export.`, onScreenText: '03 · Verify export', visual: 'step 3 verify', duration: 5 },
        { role: 'CTA', goal: 'Wrap up with one clear action', shot: 'device-frame', visualType: 'text-mask', text: ctaLine(brief), onScreenText: `Run ${t} now`, visual: 'next step cta', duration: 4 },
      ],
    },
  ]

  const options = specs.map((sp) => {
    const rawScenes = sp.build()
    const storyboard = createStoryboard(
      { ...brief, mode: sp.mode },
      rawScenes,
      { format: opts.format || brief.format, quality: opts.quality || brief.quality, fps: opts.fps, voice: opts.voice, brand: opts.brand },
    )
    const scores = scoreStoryboardOption(storyboard, cb)
    return {
      index: sp.index,
      id: sp.id,
      title: sp.title,
      structure: sp.structure,
      hook: sp.hook,
      storyboard,
      scores,
    }
  })

  return { creativeBrief: cb, hooks, options }
}

export function generateScript(brief, hook) {
  const t = topicOf(brief.idea), aud = brief.audience || 'you'
  const hooks = buildHooks(brief)
  const h = (hook && hook.trim()) || hooks[0]

  let scenes
  const mode = String(brief.mode || (brief.isDemo ? 'launch' : '')).toLowerCase()
  if (mode && VIDEO_TYPES[mode]) {
    const typeDef = getVideoType(mode)
    scenes = typeDef.buildScenes(brief, { hooks: [h, ...hooks.slice(1)], cta: ctaLine(brief) }).map((s) => ({
      ...s,
      id: s.id || uid(),
      themeId: s.themeId || 'editorial-light',
    }))
  } else {
    const angle = hashPick(t, 3)
    if (angle === 0) {
      scenes = [
        mkScene('Hook', h, `${t} bold opener`),
        mkScene('Setup', `Most ${aud} overcomplicate ${t} from day one and burn out before seeing results.`, 'overcomplicated mess vs simple'),
        mkScene('Point', `Cut the noise first. Focus on the one action that moves ${t} forward today.`, 'single focused action'),
        mkScene('Point', `Next, build a fast feedback loop so you spot what works in days, not months.`, 'fast feedback loop'),
        mkScene('Payoff', `Keep it simple like that and ${t} clicks way faster than you expect.`, 'clean result'),
        mkScene('CTA', ctaLine(brief), 'call to action'),
      ]
    } else if (angle === 1) {
      scenes = [
        mkScene('Hook', hooks[2] || h, `${t} experiment opener`),
        mkScene('Setup', `Day one felt awkward, and half the usual tips about ${t} did nothing at all.`, 'day one testing'),
        mkScene('Point', `The real turning point was stripping ${t} down to a repeatable ten-minute habit.`, 'ten minute routine'),
        mkScene('Point', `Once that clicked, the results compounded without extra effort.`, 'upward momentum'),
        mkScene('Payoff', `If you are stuck on ${t}, shrink the friction before you chase more willpower.`, 'aha moment'),
        mkScene('CTA', ctaLine(brief), 'call to action'),
      ]
    } else {
      scenes = [
        mkScene('Hook', hooks[3] || h, `${t} myth buster`),
        mkScene('Setup', `Everyone repeats the same tired rule about ${t}, and it quietly slows you down.`, 'broken rule'),
        mkScene('Point', `Instead of doing more, tighten your inputs and measure only what matters.`, 'sharp focus'),
        mkScene('Point', `Pair that with one concrete example you can copy right away.`, 'practical example'),
        mkScene('Payoff', `That single swap saves hours and makes ${t} feel effortless.`, 'smooth workflow'),
        mkScene('CTA', ctaLine(brief), 'call to action'),
      ]
    }
  }

  // Fit to the requested length: drop Point scenes first, then trim wording.
  const typeDefault = (mode && VIDEO_TYPES[mode]) ? getVideoType(mode).defaultSec : 45
  const target = Number(brief.lengthSec) || typeDefault || 45
  const totalEst = () => scenes.reduce((n, s) => n + estimateSeconds(s.text), 0)
  while (totalEst() > target * 1.2 && scenes.filter((s) => s.role === 'Point').length > 1) {
    scenes.splice(scenes.findIndex((s) => s.role === 'Point'), 1)
  }
  if (totalEst() > target * 1.2) {
    const cap = target <= 35 ? 14 : 20
    scenes = scenes.map((s) => {
      const words = s.text.split(/\s+/)
      if (words.length <= cap) return s
      return { ...s, text: words.slice(0, cap).join(' ').replace(/[,\s—-]+$/, '') + '.' }
    })
  }
  return enrichScenesWithVisuals(scenes, brief)
}

const hasHookPower = (text) => /\d/.test(text) || text.includes('?') || /\b(stop|nobody|never|secret|truth|mistake|wrong)\b/i.test(text)

export function scoreScript(scenes, rate = 1) {
  const texts = scenes.map((s) => s.text.trim()).filter(Boolean)
  const totalWords = texts.reduce((n, t) => n + t.split(/\s+/).length, 0)
  const estSeconds = Math.round(texts.reduce((n, t) => n + estimateSeconds(t, rate), 0))
  const first = texts[0] || ''
  const fw = first.split(/\s+/).filter(Boolean).length
  let hook = 40 + (fw >= 4 && fw <= 16 ? 25 : fw > 0 ? 8 : 0) + (hasHookPower(first) ? 25 : 0) + (/\byou\b/i.test(first) ? 10 : 0)
  hook = Math.min(100, hook)
  const longScenes = texts.filter((t) => estimateSeconds(t, rate) > 14).length
  let retention = Math.max(5, Math.min(100, 90 - longScenes * 12 + (scenes.some((s) => s.role === 'Payoff') ? 5 : 0) + (estSeconds >= 25 && estSeconds <= 100 ? 5 : 0)))
  const sentences = texts.join(' ').split(/[.!?]+/).filter((s) => s.trim().length > 3)
  const avgLen = sentences.length ? totalWords / sentences.length : 99
  const clarity = avgLen <= 12 ? 95 : avgLen <= 17 ? 75 : avgLen <= 22 ? 55 : 35
  const last = texts[texts.length - 1] || ''
  const cta = /\b(follow|save|share|send|comment|subscribe|watch|clone|try|install|download|visit|check|start|build|ship)\b/i.test(last) ? 90 : 25
  const overall = Math.round(hook * 0.35 + retention * 0.25 + clarity * 0.2 + cta * 0.2)
  return { overall, hook, retention, clarity, cta, estSeconds, wordCount: totalWords }
}

const FILLERS = [[/\bactually\b[,]?\s*/gi, ''], [/\bbasically\b[,]?\s*/gi, ''], [/\bliterally\b[,]?\s*/gi, ''], [/\bjust\b\s+/gi, ''], [/\bum+\b[,]?\s*/gi, ''], [/\buh+\b[,]?\s*/gi, ''], [/\bright\?\s*/gi, ''], [/\bso yeah\b[,]?\s*/gi, '']]

const CONTRACTIONS = [
  [/\bit is\b/gi, "it's"],
  [/\bthat is\b/gi, "that's"],
  [/\bthere is\b/gi, "there's"],
  [/\byou will\b/gi, "you'll"],
  [/\bwe will\b/gi, "we'll"],
  [/\bdo not\b/gi, "don't"],
  [/\bdoes not\b/gi, "doesn't"],
  [/\bcannot\b/gi, "can't"],
  [/\blet us\b/gi, "let's"],
]

const HYPE_WORDS_RE = /\b(unlock|seamless|seamlessly|game-changer|game changer|elevate|revolutionize|supercharge|delve|tapestry|unleash|next-level|next level|empower|synergy|transformative|cutting-edge|cutting edge)\b/gi

export function fixScript(scenes, brief) {
  const changes = []
  let out = scenes.map((s) => ({ ...s }))
  out = out.map((s, i) => {
    let t = s.text
    for (const [re, rep] of FILLERS) t = t.replace(re, rep)
    t = t.replace(HYPE_WORDS_RE, '')
    for (const [re, rep] of CONTRACTIONS) t = t.replace(re, rep)
    t = t.replace(/\s*—\s*/g, ', ').replace(/(,\s*){2,}/g, ', ')
    t = t.replace(/\s{2,}/g, ' ').replace(/\s+([.,!?])/g, '$1').replace(/,\s*([.!?])/g, '$1').trim()
    if (t && t !== s.text.trim()) changes.push(`Scene ${i + 1}: tightened spoken copy.`)
    return { ...s, text: t || s.text, narration: t || s.text }
  })
  const first = out[0]
  const modeLower = String(brief?.mode || '').toLowerCase()
  if (first && first.role === 'Hook' && !['short', 'feature', 'hackathon', 'walkthrough', 'tutorial'].includes(modeLower)) {
    const w = first.text.split(/\s+/).filter(Boolean).length
    if (!(hasHookPower(first.text) && w <= 18)) {
      first.text = buildHooks(brief)[0]
      first.narration = first.text
      first.onScreenText = shortHeadline(first.text, 7)
      first.headline = first.onScreenText
      changes.push('Hook rewritten with a bold claim + curiosity gap.')
    }
  }
  out = out.map((s, i) => {
    const words = s.text.split(/\s+/)
    if (words.length > 26) {
      const cut = words.slice(0, 24).join(' ').replace(/[.,;:\s]+$/, '') + '.'
      changes.push(`Scene ${i + 1} shortened from ${words.length} to ${cut.split(/\s+/).length} words.`)
      return { ...s, text: cut }
    }
    return s
  })
  const li = out.length - 1
  if (li >= 0 && !/\b(follow|save|share|send|comment|subscribe)\b/i.test(out[li].text)) {
    out[li] = { ...out[li], text: `${out[li].text.replace(/[.\s]+$/, '')}. ${ctaLine(brief)}` }
    changes.push('Final scene now ends with a clear CTA.')
  }
  if (!changes.length) changes.push('Script already clean — no fixes needed.')
  return { scenes: out, changes }
}

export function socialCaption(brief, hookText) {
  const all = `${brief.idea} ${brief.audience} ${brief.goal}`.toLowerCase()
  const plat = String(brief.platform || '').toLowerCase()
  const pool = [[/money|business|earn|startup/, '#startup'], [/fit|health|gym|yoga/, '#fitness'], [/food|recipe|cook/, '#foodie'], [/tech|code|ai|software|studio|video|agent/, '#ai'], [/dev|cli|web|app|build/, '#webdev'], [/study|exam|student/, '#studywithme'], [/morning|habit/, '#productivity']]
  const tags = brief.isDemo || /youtube|linkedin|x\b/.test(plat)
    ? ['#devtools', '#buildinpublic']
    : ['#shorts', '#reels']
  for (const [re, tag] of pool) if (re.test(all) && !tags.includes(tag)) tags.push(tag)
  const ctaPrompt = brief.isDemo
    ? 'Try it out and drop feedback in the comments.'
    : String(brief.goal).toLowerCase().includes('comment')
      ? 'Tell me your take in the comments. I read every one.'
      : 'Follow for part 2 tomorrow.'
  const caption = `${hookText}\n\n${ctaPrompt}\n\n${tags.slice(0, 6).join(' ')}`
  return { caption, hashtags: tags.slice(0, 6) }
}

const TRAILING_WEAK = new Set(['a', 'an', 'the', 'on', 'in', 'at', 'to', 'of', 'for', 'by', 'or', 'and', 'with'])

export function chunkText(text, size = 4) {
  const words = String(text || '').trim().split(/\s+/).filter(Boolean)
  if (!words.length) return [text]
  const out = []
  let i = 0
  while (i < words.length) {
    let end = Math.min(words.length, i + size)
    // Prefer breaking at punctuation within window
    for (let k = i + 1; k < end; k++) {
      if (/[,;:.!?]$/.test(words[k - 1])) { end = k; break }
    }
    // Never end a caption chunk on a weak dangling word like a/the/on
    while (end < words.length && TRAILING_WEAK.has(words[end - 1].toLowerCase().replace(/[^a-z]/g, ''))) {
      end++
    }
    out.push(words.slice(i, end).join(' '))
    i = end
  }
  return out.length ? out : [text]
}

function srtTime(sec) {
  const p = (n, l = 2) => String(n).padStart(l, '0')
  const totalMs = Math.max(0, Math.round(Number(sec) * 1000))
  const h = Math.floor(totalMs / 3600000)
  const m = Math.floor(totalMs / 60000) % 60
  const s = Math.floor(totalMs / 1000) % 60
  const ms = totalMs % 1000
  return `${p(h)}:${p(m)}:${p(s)},${p(ms, 3)}`
}

export function resolveQuality(q) {
  return String(q || '').toLowerCase().trim() === '1080p' ? '1080p' : '720p'
}

export function snapDurationToBeat(sec, bpm = 120, beatsPerUnit = 2) {
  const safeBpm = Math.max(60, Math.min(200, Number(bpm) || 120))
  const step = (60 / safeBpm) * Math.max(1, Number(beatsPerUnit) || 2)
  return Math.max(step, Math.ceil(Math.max(0.5, Number(sec) || 0) / step) * step)
}

export function buildChapters(scenes, rate = 1, durations = []) {
  let offset = 0
  return scenes.map((s, i) => {
    const m = String(Math.floor(offset / 60)).padStart(2, '0')
    const sec = String(Math.floor(offset % 60)).padStart(2, '0')
    const label = String(s.headline || s.eyebrow || s.role || `Scene ${i + 1}`).replace(/\s+/g, ' ').trim()
    offset += durations[i] || estimateSeconds(s.text, rate)
    return `${m}:${sec} ${label}`
  }).join('\n')
}

export function buildSrt(scenes, rate = 1, durations = [], clips = []) {
  let offset = 0
  const lines = []
  let idx = 1
  scenes.forEach((s, si) => {
    const dur = durations[si] || estimateSeconds(s.text, rate)
    const cues = clips[si]?.cues
    if (Array.isArray(cues) && cues.length > 0) {
      for (const cue of cues) {
        lines.push(`${idx++}\n${srtTime(offset + cue.start)} --> ${srtTime(offset + cue.end)}\n${cue.text}\n`)
      }
    } else {
      const chunks = chunkText(s.text, 3)
      const per = dur / Math.max(1, chunks.length)
      chunks.forEach((c, i) => {
        lines.push(`${idx++}\n${srtTime(offset + i * per)} --> ${srtTime(offset + (i + 1) * per)}\n${c.toUpperCase()}\n`)
      })
    }
    offset += dur
  })
  return lines.join('\n')
}

export function slugify(s) {
  return String(s || 'video').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48) || 'video'
}

export function normalizeFormat(f) {
  const v = String(f || '').toLowerCase().trim()
  if (['9:16', 'portrait', 'vertical', 'shorts', 'reels', 'tiktok'].includes(v) || /(^|\s)(9:16|portrait|vertical|shorts?|reels?|tiktok)(\s|$)/.test(v)) return '9:16'
  if (['16:9', 'landscape', 'youtube', 'horizontal', 'wide'].includes(v) || /(^|\s)(16:9|landscape|horizontal|wide|youtube)(\s|$)/.test(v)) return '16:9'
  if (['1:1', 'square', 'feed'].includes(v) || /(^|\s)(1:1|square|feed)(\s|$)/.test(v)) return '1:1'
  return '9:16'
}

export function normalizeAccent(a) {
  const v = String(a || '').toLowerCase().trim()
  if (!v || v === 'any' || v === 'auto') return ''
  if (['in', 'indian', 'india', 'en-in'].includes(v)) return 'in'
  if (['us', 'usa', 'american', 'en-us'].includes(v)) return 'us'
  if (['uk', 'gb', 'british', 'en-gb'].includes(v)) return 'uk'
  return ''
}

export function normalizeGender(g) {
  const v = String(g || '').toLowerCase().trim()
  if (!v || v === 'any' || v === 'auto') return ''
  if (v === 'm' || v === 'male' || v === 'man') return 'Male'
  if (v === 'f' || v === 'female' || v === 'woman') return 'Female'
  return ''
}

export function resolveVoice(input, opts = {}) {
  const raw = String(input || '').trim()
  const v = raw.toLowerCase()
  const accent = normalizeAccent(opts.accent)
  const gender = normalizeGender(opts.gender)

  // Allow direct Edge TTS voice IDs like en-IN-PrabhatNeural or en-IN-NeerjaExpressiveNeural
  if (/^[a-z]{2}-[A-Z]{2}-.+Neural$/i.test(raw)) {
    const isIn = /^en-in-/i.test(raw)
    const isUk = /^en-gb-/i.test(raw)
    const g = /prabhat|andrew|brian|oliver|christopher|eric|guy|roger|steffan/i.test(raw) ? 'Male' : 'Female'
    return {
      id: raw,
      name: raw,
      gender: gender || g,
      accent: accent || (isIn ? 'in' : isUk ? 'uk' : 'us'),
      accentLabel: isIn ? 'Indian English' : isUk ? 'UK English' : 'US English',
      edgeVoice: raw,
      edgeRate: '+0%',
      edgePitch: '+0Hz',
      label: 'Custom Edge Neural Voice',
      pitch: 1.0,
      rate: 1.0,
      bestFor: 'Custom voice',
    }
  }

  if (v && v !== 'auto' && v !== 'male' && v !== 'female') {
    const byId = VOICES.find((x) => x.id === v)
    if (byId) return byId
    const byName = VOICES.find((x) => x.name.toLowerCase() === v)
    if (byName) return byName
  }

  const effectiveGender = gender || (v === 'male' ? 'Male' : v === 'female' ? 'Female' : '')
  const pool = VOICES.filter((x) => (!accent || x.accent === accent) && (!effectiveGender || x.gender === effectiveGender))
  if (pool.length) return pool[0]

  // Fallback by accent or gender alone
  const byAccent = accent ? VOICES.find((x) => x.accent === accent) : null
  if (byAccent) return byAccent
  const byGender = effectiveGender ? VOICES.find((x) => x.gender === effectiveGender) : null
  if (byGender) return byGender

  // Default to Indian English female narrator (Priya)
  return VOICES.find((x) => x.id === 'priya') || VOICES[0]
}
