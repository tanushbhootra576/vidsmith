// Vidsmith design genes — seeded, coherent variation within each creative
// direction. A variant changes composition (stage grammar, cards, alignment,
// backdrop, captions, transition, layout, motion pace, tempo) without breaking
// the direction's identity, and the learning ledger decides which variant wins.
import { hashString } from './direction.js'
import { ideaMemory, rankArms, recentUseDistances } from './learn.js'

export const VARIANT_COUNT = 8

export const GENE_POOLS = {
  'ink-editorial': {
    grammar: ['full-bleed-editorial', 'cinema-stage'],
    cardStyle: ['editorial', 'paper', 'rounded'],
    decoration: ['rule', 'ticker', 'corner'],
    background: ['paper', 'dots', 'subtle-gradient'],
    captionStyle: ['clean', 'minimal'],
    transition: ['pan-slide', 'halftone', 'wipe'],
    layout: ['default', 'split'],
    motionPace: ['calm', 'steady'],
    titleAlign: ['left', 'left', 'center'],
    bpmShift: [-3, 0, 3],
  },
  'brutal-poster': {
    grammar: ['full-bleed-editorial', 'cli-workbench'],
    cardStyle: ['brutal', 'sharp'],
    decoration: ['bars', 'dots', 'corner'],
    background: ['stripes', 'dots', 'blocks'],
    captionStyle: ['bold', 'boxed'],
    transition: ['flash', 'wipe', 'halftone'],
    layout: ['split', 'default'],
    motionPace: ['snappy', 'steady'],
    titleAlign: ['left', 'left', 'center'],
    bpmShift: [0, 4, -4],
  },
  'midnight-terminal': {
    grammar: ['cli-workbench', 'full-bleed-editorial', 'bento-tiles'],
    cardStyle: ['terminal', 'sharp'],
    decoration: ['corner', 'bars', 'dots'],
    background: ['scanlines', 'blueprint', 'subtle-gradient'],
    captionStyle: ['minimal', 'boxed', 'clean'],
    transition: ['glitch', 'shutter', 'flash', 'wipe'],
    layout: ['split', 'default'],
    motionPace: ['snappy', 'steady'],
    titleAlign: ['left'],
    bpmShift: [0, -4, 4],
  },
  'swiss-modern': {
    grammar: ['full-bleed-editorial', 'bento-tiles'],
    cardStyle: ['sharp', 'editorial', 'rounded'],
    decoration: ['rule', 'corner', 'dots'],
    background: ['blueprint', 'subtle-gradient', 'solid'],
    captionStyle: ['boxed', 'clean', 'minimal'],
    transition: ['wipe', 'shutter', 'pan-slide'],
    layout: ['default', 'split'],
    motionPace: ['steady', 'snappy'],
    titleAlign: ['left', 'center'],
    bpmShift: [0, 4],
  },
  'neon-dusk': {
    grammar: ['bento-tiles', 'cinema-stage', 'full-bleed-editorial'],
    cardStyle: ['glass', 'rounded', 'editorial'],
    decoration: ['sun', 'dots', 'rule'],
    background: ['gradient-mesh', 'vignette', 'dots'],
    captionStyle: ['neon', 'bold', 'boxed'],
    transition: ['zoom-morph', 'iris', 'halftone'],
    layout: ['default', 'split'],
    motionPace: ['steady', 'calm'],
    titleAlign: ['center', 'left'],
    bpmShift: [-4, 0, 4],
  },
  'warm-zine': {
    grammar: ['bento-tiles', 'full-bleed-editorial'],
    cardStyle: ['paper', 'editorial', 'rounded'],
    decoration: ['ticker', 'rule', 'dots'],
    background: ['dots', 'paper', 'subtle-gradient'],
    captionStyle: ['bold', 'clean', 'boxed'],
    transition: ['wipe', 'pan-slide', 'halftone'],
    layout: ['default', 'split'],
    motionPace: ['calm', 'steady'],
    titleAlign: ['left', 'center'],
    bpmShift: [-2, 2],
  },
  'deep-blueprint': {
    grammar: ['cli-workbench', 'bento-tiles', 'cinema-stage'],
    cardStyle: ['sharp', 'editorial', 'glass'],
    decoration: ['corner', 'rule', 'bars'],
    background: ['blueprint', 'subtle-gradient', 'scanlines'],
    captionStyle: ['minimal', 'clean', 'boxed'],
    transition: ['shutter', 'pan-slide', 'wipe'],
    layout: ['split', 'default'],
    motionPace: ['calm', 'steady'],
    titleAlign: ['left'],
    bpmShift: [0, -4],
  },
  'solar-cinema': {
    grammar: ['cinema-stage', 'full-bleed-editorial', 'bento-tiles'],
    cardStyle: ['rounded', 'editorial', 'glass'],
    decoration: ['bars', 'sun', 'rule'],
    background: ['sunburst', 'vignette', 'gradient-mesh'],
    captionStyle: ['bold', 'boxed', 'clean'],
    transition: ['halftone', 'iris', 'zoom-morph'],
    layout: ['default', 'split'],
    motionPace: ['steady', 'calm'],
    titleAlign: ['center', 'center', 'left'],
    bpmShift: [-4, 0, 4],
  },
  'mono-noir': {
    grammar: ['cinema-stage', 'full-bleed-editorial'],
    cardStyle: ['editorial', 'sharp', 'glass'],
    decoration: ['rule', 'ticker', 'corner'],
    background: ['vignette', 'subtle-gradient', 'paper'],
    captionStyle: ['clean', 'minimal'],
    transition: ['iris', 'halftone', 'shutter'],
    layout: ['default', 'split'],
    motionPace: ['calm', 'steady'],
    titleAlign: ['center', 'left'],
    bpmShift: [-3, 0, 3],
  },
  'cobalt-pop': {
    grammar: ['bento-tiles', 'full-bleed-editorial'],
    cardStyle: ['rounded', 'editorial', 'glass'],
    decoration: ['dots', 'bars', 'rule'],
    background: ['blocks', 'dots', 'subtle-gradient'],
    captionStyle: ['boxed', 'bold', 'clean'],
    transition: ['flash', 'zoom-morph', 'wipe'],
    layout: ['default', 'split'],
    motionPace: ['snappy', 'steady'],
    titleAlign: ['left', 'center'],
    bpmShift: [0, 4],
  },
}

function canonicalGenes(direction) {
  return {
    stageGrammar: direction.stageGrammar || 'full-bleed-editorial',
    cardStyle: direction.cardStyle || 'rounded',
    decoration: direction.decoration || 'rule',
    titleAlign: direction.titleAlign || 'left',
    background: direction.background || 'solid',
    captionStyle: direction.captionStyle || 'clean',
    transition: direction.transition || 'halftone',
    layout: direction.layout || 'default',
    motionPace: 'steady',
    bpmShift: 0,
  }
}

function pick(pool, h) {
  const arr = Array.isArray(pool) && pool.length ? pool : ['steady']
  return arr[h % arr.length]
}

export function genesForVariant(direction, index = 0) {
  const id = String(direction?.id || 'custom')
  const base = canonicalGenes(direction || {})
  if (!index) return { ...base }
  const pools = GENE_POOLS[id] || {}
  const h = hashString(`${id}|variant|${index}`)
  let n = h
  const next = (pool, fallback) => {
    n = (Math.imul(n, 1664525) + 1013904223) >>> 0
    return pick(pool, n >>> 8) ?? fallback
  }
  const genes = {
    stageGrammar: next(pools.grammar, base.stageGrammar),
    cardStyle: next(pools.cardStyle, base.cardStyle),
    decoration: next(pools.decoration, base.decoration),
    titleAlign: next(pools.titleAlign, base.titleAlign),
    background: next(pools.background, base.background),
    captionStyle: next(pools.captionStyle, base.captionStyle),
    transition: next(pools.transition, base.transition),
    layout: next(pools.layout, base.layout),
    motionPace: next(pools.motionPace, base.motionPace),
    bpmShift: Number(next(pools.bpmShift, 0)) || 0,
  }
  const same = Object.keys(base).every((k) => genes[k] === base[k])
  if (same) {
    genes.decoration = (pools.decoration || []).find((d) => d !== base.decoration) || base.decoration
    genes.motionPace = (pools.motionPace || []).find((m) => m !== base.motionPace) || (base.motionPace === 'steady' ? 'snappy' : 'steady')
  }
  return genes
}

export function variantLabel(genes) {
  return `${genes.stageGrammar} · ${genes.cardStyle} · ${genes.decoration} · ${genes.transition}`
}

export function listVariants(direction, count = VARIANT_COUNT) {
  const n = Math.max(2, Math.min(24, Number(count) || VARIANT_COUNT))
  const seen = new Set()
  const out = []
  for (let i = 0; i < n; i++) {
    const genes = genesForVariant(direction, i)
    const sig = JSON.stringify(genes)
    if (seen.has(sig)) {
      genes.decoration = (genes.decoration === 'sun' ? 'dots' : 'sun')
      genes.motionPace = genes.motionPace === 'steady' ? 'snappy' : 'steady'
    }
    seen.add(JSON.stringify(genes))
    out.push({ id: `v${i}`, genes, label: variantLabel(genes) })
  }
  return out
}

export function variantById(direction, id, count = VARIANT_COUNT) {
  const variants = listVariants(direction, count)
  return variants.find((v) => v.id === id) || variants[0]
}

/** Resolve a pinned variant id (e.g. from project.json), merging stored genes. */
export function resolveVariant(direction, { variant = '', genes = null } = {}) {
  const id = String(variant || '')
  if (!/^v\d+$/.test(id)) return null
  const idx = Number(id.slice(1))
  if (!Number.isInteger(idx) || idx < 0 || idx >= 24) return null
  const base = genesForVariant(direction, idx)
  const merged = genes && typeof genes === 'object' && !Array.isArray(genes) ? { ...base, ...genes } : base
  return { variant: id, genes: merged, label: variantLabel(merged), ranked: [], pinned: true }
}

/**
 * Choose a design variant for a direction. With a learning ledger, variants are
 * ranked by historical reward (plus exploration); the last variant used for the
 * same idea is penalized so repeated runs get a fresh composition.
 */
export function selectDesignVariant(direction, { idea = '', seed = '', mode = '', ledger = null, count = VARIANT_COUNT } = {}) {
  const variants = listVariants(direction, count)
  const dirId = String(direction?.id || 'custom')
  if (!ledger) {
    const idx = hashString(`${idea}|${seed}|${dirId}`) % variants.length
    const picked = variants[idx]
    return { variant: picked.id, genes: picked.genes, label: picked.label, ranked: [] }
  }
  const armIds = variants.map((v) => `${dirId}/${v.id}`)
  const ranked = rankArms(armIds, { ledger, mode, idea, seed, kind: 'variant' })
  const memory = ideaMemory(ledger, idea)
  const recencyWeights = [0.12, 0.07, 0.04, 0.02]
  const adjust = (row) => {
    const hits = recentUseDistances(ledger, (r) => `${r?.vibe}/${r?.variant}` === row.id, recencyWeights.length)
    const recency = hits.length ? (recencyWeights[hits[0] - 1] || 0) : 0
    let score = row.score - recency
    if (memory && memory.lastVibe === dirId && `${dirId}/${memory.lastVariant}` === row.id) score -= 0.35
    return score
  }
  const best = [...ranked].sort((a, b) => adjust(b) - adjust(a) || a.id.localeCompare(b.id))[0]
  const variantId = String(best.id).split('/').pop()
  const picked = variants.find((v) => v.id === variantId) || variants[0]
  return { variant: picked.id, genes: picked.genes, label: picked.label, ranked }
}
