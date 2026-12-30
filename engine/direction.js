// Vidsmith creative directions — each one is a complete visual + audio identity:
// palette, typography, card/frame language, backdrop, captions, motion, music, and voice.
import { ideaMemory, rankArms, recentUseDistances } from './learn.js'

export function hashString(str) {
  let h = 2166136261
  const s = String(str || '')
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

const normalizeId = (value) => String(value || '').trim().toLowerCase().replace(/[_\s]+/g, '-')

export const DIRECTIONS = [
  {
    id: 'ink-editorial',
    name: 'Ink Editorial',
    tagline: 'Quiet paper, serif headlines, considered spacing',
    theme: 'ink-paper',
    voice: 'hollie',
    captionStyle: 'clean',
    frame: 'clean',
    background: 'paper',
    layout: 'default',
    music: 'lofi',
    bpm: 84,
    transition: 'pan-slide',
    cardStyle: 'editorial',
    stageGrammar: 'full-bleed-editorial',
    decoration: 'rule',
    titleAlign: 'left',
    uppercase: false,
    displayFont: 'Georgia, "Times New Roman", serif',
    displayWeight: 700,
    bodyFont: '"Segoe UI", system-ui, sans-serif',
    bodyWeight: 500,
    monoFont: '"Consolas", "Courier New", monospace',
    displayTracking: '-0.6px',
  },
  {
    id: 'brutal-poster',
    name: 'Brutalist Poster',
    tagline: 'Loud type, hard borders, punchy beat',
    theme: 'brutal-signal',
    voice: 'kabir',
    captionStyle: 'bold',
    frame: 'brutal',
    background: 'stripes',
    layout: 'split',
    music: 'beat',
    bpm: 124,
    transition: 'flash',
    cardStyle: 'brutal',
    stageGrammar: 'full-bleed-editorial',
    decoration: 'bars',
    titleAlign: 'left',
    uppercase: true,
    displayFont: '"Arial Black", Impact, "Bahnschrift", sans-serif',
    displayWeight: 900,
    bodyFont: '"Trebuchet MS", "Segoe UI", sans-serif',
    bodyWeight: 700,
    monoFont: '"Courier New", Consolas, monospace',
    displayTracking: '-1px',
  },
  {
    id: 'midnight-terminal',
    name: 'Midnight Terminal',
    tagline: 'Phosphor mono, scanline dark, chiptune ticks',
    theme: 'midnight-phosphor',
    voice: 'ryan',
    captionStyle: 'minimal',
    frame: 'terminal',
    background: 'scanlines',
    layout: 'split',
    music: 'chiptune',
    bpm: 132,
    transition: 'glitch',
    cardStyle: 'terminal',
    stageGrammar: 'cli-workbench',
    decoration: 'corner',
    titleAlign: 'left',
    uppercase: true,
    displayFont: '"Consolas", "Courier New", monospace',
    displayWeight: 700,
    bodyFont: '"Segoe UI", system-ui, sans-serif',
    bodyWeight: 500,
    monoFont: '"Consolas", "Courier New", monospace',
    displayTracking: '0px',
  },
  {
    id: 'swiss-modern',
    name: 'Swiss Modern',
    tagline: 'White space, strict grid, red accent, clean pulse',
    theme: 'swiss-red',
    voice: 'oliver',
    captionStyle: 'boxed',
    frame: 'minimal',
    background: 'blueprint',
    layout: 'default',
    music: 'pulse',
    bpm: 116,
    transition: 'wipe',
    cardStyle: 'sharp',
    stageGrammar: 'full-bleed-editorial',
    decoration: 'rule',
    titleAlign: 'left',
    uppercase: false,
    displayFont: '"Helvetica Neue", Arial, "Segoe UI", sans-serif',
    displayWeight: 800,
    bodyFont: 'Arial, "Segoe UI", sans-serif',
    bodyWeight: 600,
    monoFont: '"Consolas", "Courier New", monospace',
    displayTracking: '-0.8px',
  },
  {
    id: 'neon-dusk',
    name: 'Neon Dusk',
    tagline: 'Glass cards, violet glow, synth pulse',
    theme: 'neon-dusk',
    voice: 'zara',
    captionStyle: 'neon',
    frame: 'cinema',
    background: 'gradient-mesh',
    layout: 'default',
    music: 'pulse',
    bpm: 112,
    transition: 'zoom-morph',
    cardStyle: 'glass',
    stageGrammar: 'bento-tiles',
    decoration: 'sun',
    titleAlign: 'center',
    uppercase: true,
    displayFont: '"Bahnschrift", "Arial Narrow", Verdana, sans-serif',
    displayWeight: 800,
    bodyFont: '"Segoe UI", system-ui, sans-serif',
    bodyWeight: 500,
    monoFont: '"Consolas", "Courier New", monospace',
    displayTracking: '1px',
  },
  {
    id: 'warm-zine',
    name: 'Warm Zine',
    tagline: 'Craft paper, taped edges, lo-fi warmth',
    theme: 'warm-zine',
    voice: 'meera',
    captionStyle: 'bold',
    frame: 'print',
    background: 'dots',
    layout: 'default',
    music: 'lofi',
    bpm: 90,
    transition: 'wipe',
    cardStyle: 'paper',
    stageGrammar: 'bento-tiles',
    decoration: 'ticker',
    titleAlign: 'left',
    uppercase: false,
    displayFont: 'Georgia, "Palatino Linotype", serif',
    displayWeight: 700,
    bodyFont: '"Trebuchet MS", "Segoe UI", sans-serif',
    bodyWeight: 500,
    monoFont: '"Courier New", Consolas, monospace',
    displayTracking: '0px',
  },
  {
    id: 'deep-blueprint',
    name: 'Deep Blueprint',
    tagline: 'Technical cyan grid, cinematic swell, measured cuts',
    theme: 'deep-blueprint',
    voice: 'vikram',
    captionStyle: 'minimal',
    frame: 'minimal',
    background: 'blueprint',
    layout: 'split',
    music: 'cinematic',
    bpm: 76,
    transition: 'shutter',
    cardStyle: 'sharp',
    stageGrammar: 'cli-workbench',
    decoration: 'corner',
    titleAlign: 'left',
    uppercase: true,
    displayFont: '"Bahnschrift", "Trebuchet MS", sans-serif',
    displayWeight: 700,
    bodyFont: '"Segoe UI", system-ui, sans-serif',
    bodyWeight: 500,
    monoFont: '"Consolas", "Courier New", monospace',
    displayTracking: '1.2px',
  },
  {
    id: 'solar-cinema',
    name: 'Solar Cinema',
    tagline: 'Letterboxed, amber glow, dramatic score',
    theme: 'solar-plum',
    voice: 'aarav',
    captionStyle: 'bold',
    frame: 'cinema',
    background: 'sunburst',
    layout: 'default',
    music: 'cinematic',
    bpm: 92,
    transition: 'halftone',
    cardStyle: 'rounded',
    stageGrammar: 'cinema-stage',
    decoration: 'bars',
    titleAlign: 'center',
    uppercase: true,
    displayFont: 'Impact, "Arial Black", "Bahnschrift", sans-serif',
    displayWeight: 900,
    bodyFont: 'Georgia, "Times New Roman", serif',
    bodyWeight: 500,
    monoFont: '"Courier New", Consolas, monospace',
    displayTracking: '0.5px',
  },
  {
    id: 'mono-noir',
    name: 'Mono Noir',
    tagline: 'Black, bone, one gold accent, slow ambient',
    theme: 'mono-cinema',
    voice: 'emma',
    captionStyle: 'clean',
    frame: 'cinema',
    background: 'vignette',
    layout: 'default',
    music: 'ambient',
    bpm: 70,
    transition: 'iris',
    cardStyle: 'editorial',
    stageGrammar: 'cinema-stage',
    decoration: 'rule',
    titleAlign: 'center',
    uppercase: false,
    displayFont: 'Georgia, "Times New Roman", serif',
    displayWeight: 700,
    bodyFont: '"Segoe UI", system-ui, sans-serif',
    bodyWeight: 500,
    monoFont: '"Consolas", "Courier New", monospace',
    displayTracking: '-0.3px',
  },
  {
    id: 'cobalt-pop',
    name: 'Cobalt Pop',
    tagline: 'Bright blocks, rounded cards, bouncy uplift',
    theme: 'cobalt-cream',
    voice: 'priya',
    captionStyle: 'boxed',
    frame: 'clean',
    background: 'blocks',
    layout: 'default',
    music: 'uplift',
    bpm: 122,
    transition: 'flash',
    cardStyle: 'rounded',
    stageGrammar: 'full-bleed-editorial',
    decoration: 'dots',
    titleAlign: 'left',
    uppercase: true,
    displayFont: '"Trebuchet MS", Verdana, sans-serif',
    displayWeight: 800,
    bodyFont: '"Segoe UI", system-ui, sans-serif',
    bodyWeight: 500,
    monoFont: '"Consolas", "Courier New", monospace',
    displayTracking: '0px',
  },
]

export const DIRECTION_IDS = DIRECTIONS.map((d) => d.id)

export function directionById(id) {
  const key = normalizeId(id)
  return DIRECTIONS.find((d) => d.id === key) || null
}

/**
 * Resolve a creative direction. Explicit ids win; "random" and an explicit seed
 * pick by hash; "auto"/missing is deterministic per idea (or seed when given),
 * and when a learning ledger is supplied it ranks directions by past outcomes
 * while avoiding an immediate repeat for the same idea.
 */
export function resolveDirection(input, opts = {}) {
  const raw = normalizeId(input || 'auto')
  const idea = String(opts.idea || '')
  const hasSeed = opts.seed !== undefined && opts.seed !== null && String(opts.seed) !== ''
  const seedBase = hasSeed ? String(opts.seed) : ''

  if (raw && raw !== 'auto' && raw !== 'random') {
    const hit = directionById(raw)
    if (hit) {
      const seed = hasSeed ? hashString(seedBase) : hashString(`${idea}|${hit.id}`)
      return { ...hit, seed }
    }
  }

  let picked = null
  if (raw === 'random') {
    const idx = hasSeed ? hashString(seedBase) % DIRECTIONS.length : Math.floor(Math.random() * DIRECTIONS.length)
    picked = DIRECTIONS[idx]
  } else if (opts.ledger) {
    const ranked = rankArms(DIRECTIONS.map((d) => d.id), { ledger: opts.ledger, mode: opts.mode || '', idea, seed: seedBase, kind: 'direction' })
    const memory = ideaMemory(opts.ledger, idea)
    const recencyWeights = [0.08, 0.05, 0.03, 0.015]
    const scored = ranked.map((row) => {
      const hits = recentUseDistances(opts.ledger, (r) => r?.vibe === row.id, recencyWeights.length)
      const recency = hits.length ? (recencyWeights[hits[0] - 1] || 0) : 0
      return {
        ...row,
        pickScore: row.score - recency - (memory && memory.lastVibe === row.id ? 0.25 : 0),
      }
    })
    scored.sort((a, b) => b.pickScore - a.pickScore || a.id.localeCompare(b.id))
    picked = DIRECTIONS.find((d) => d.id === scored[0]?.id) || DIRECTIONS[0]
  } else {
    const idx = hashString(`${raw}|${idea}|${seedBase}`) % DIRECTIONS.length
    picked = DIRECTIONS[idx]
  }
  const seed = hasSeed ? hashString(seedBase) : hashString(`${idea}|${picked.id}`)
  return { ...picked, seed }
}

export function listDirections() {
  return DIRECTIONS.map((d) => ({ ...d }))
}
