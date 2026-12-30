// Vidsmith page-first pipeline — builds or loads a real webpage, screenshots its
// sections at high resolution, writes a storyboard from the page's own copy, and
// hands the scenes to the voice / music / render / eval pipeline.
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { CAPTURE_HIDE_CSS, killTree, waitForUrl } from './capture.js'
import { THEMES, estimateSeconds, generateScript, normalizeFormat, resolveQuality } from './brain.js'
import { launchBrowser, videoSize } from './render.js'
import { getVideoType } from './types/index.js'

export const PAGE_HIDE_CSS = `
  ${CAPTURE_HIDE_CSS}
  [id*="cookie" i], [class*="cookie" i], [id*="consent" i], [class*="consent" i], [class*="gdpr" i] {
    display: none !important;
  }
`

// ---------- color helpers ----------

export function parseCssColor(value) {
  const s = String(value || '').trim().toLowerCase()
  if (!s || s === 'transparent') return null
  let m = s.match(/^#([0-9a-f]{3,8})$/)
  if (m) {
    let hex = m[1]
    if (hex.length === 3) hex = hex.split('').map((c) => c + c).join('')
    if (hex.length === 4) hex = hex.slice(0, 3).split('').map((c) => c + c).join('') + hex[3] + hex[3]
    if (hex.length !== 6 && hex.length !== 8) return null
    return {
      r: parseInt(hex.slice(0, 2), 16),
      g: parseInt(hex.slice(2, 4), 16),
      b: parseInt(hex.slice(4, 6), 16),
      a: hex.length === 8 ? parseInt(hex.slice(6, 8), 16) / 255 : 1,
    }
  }
  m = s.match(/^rgba?\(\s*([\d.]+)\s*[,\s]\s*([\d.]+)\s*[,\s]\s*([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/)
  if (!m) return null
  const alpha = m[4] === undefined ? 1 : (m[4].endsWith('%') ? parseFloat(m[4]) / 100 : parseFloat(m[4]))
  return { r: clampByte(m[1]), g: clampByte(m[2]), b: clampByte(m[3]), a: Number.isFinite(alpha) ? alpha : 1 }
}

function clampByte(v) { return Math.max(0, Math.min(255, Math.round(Number(v) || 0))) }

function hex2(n) { return clampByte(n).toString(16).padStart(2, '0') }

export function rgbToHex({ r, g, b }) { return `#${hex2(r)}${hex2(g)}${hex2(b)}` }

export function mixHex(a, b, t) {
  const ca = parseCssColor(a), cb = parseCssColor(b)
  if (!ca || !cb) return a || b || '#808080'
  const k = Math.max(0, Math.min(1, t))
  return rgbToHex({ r: ca.r + (cb.r - ca.r) * k, g: ca.g + (cb.g - ca.g) * k, b: ca.b + (cb.b - ca.b) * k })
}

export function rgbaFromHex(hex, alpha = 1) {
  const c = parseCssColor(hex)
  if (!c) return `rgba(128,128,128,${alpha})`
  return `rgba(${c.r},${c.g},${c.b},${alpha})`
}

function relLum(hex) {
  const c = parseCssColor(hex)
  if (!c) return 0
  const f = (v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4 }
  return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b)
}

export function contrastRatio(a, b) {
  const la = relLum(a), lb = relLum(b)
  const hi = Math.max(la, lb), lo = Math.min(la, lb)
  return (hi + 0.05) / (lo + 0.05)
}

function saturation(c) {
  if (!c) return 0
  const mx = Math.max(c.r, c.g, c.b), mn = Math.min(c.r, c.g, c.b)
  return mx === 0 ? 0 : (mx - mn) / mx
}

export function isDarkHex(hex) { return relLum(hex) < 0.42 }

// ---------- viewport / theme ----------

export function pageViewport(format = '16:9', quality = '720p') {
  const [width, height] = videoSize(normalizeFormat(format), resolveQuality(quality))
  let vw, vh
  if (width > height) { vw = 1280; vh = Math.round((1280 * height) / width) }
  else if (width === height) { vw = 1000; vh = 1000 }
  else { vh = 720; vw = Math.round((720 * width) / height) }
  const dsf = Math.max(1.5, Math.min(2.5, width / vw))
  return { width, height, vw, vh, dsf }
}

export function buildThemeFromColors({ bg, fg, accent, fallback = null } = {}) {
  const fb = fallback || THEMES[0]
  let bgHex = null
  if (bg) { const c = parseCssColor(bg); if (c && c.a > 0.5) bgHex = rgbToHex(c) }
  if (!bgHex) bgHex = fb.bg || '#0f1014'
  let fgHex = null
  if (fg) { const c = parseCssColor(fg); if (c && c.a > 0.5) fgHex = rgbToHex(c) }
  if (!fgHex || contrastRatio(bgHex, fgHex) < 4.2) {
    fgHex = isDarkHex(bgHex) ? '#f6f3ea' : '#111214'
  }
  let accentHex = null
  if (accent) { const c = parseCssColor(accent); if (c && c.a > 0.5) accentHex = rgbToHex(c) }
  if (!accentHex || accentHex === bgHex || contrastRatio(bgHex, accentHex) < 1.8) {
    accentHex = fb.accent || '#ff5a2a'
  }
  return {
    id: 'page',
    name: 'Page palette',
    bg: bgHex,
    fg: fgHex,
    accent: accentHex,
    muted: mixHex(bgHex, fgHex, 0.6),
    surface: mixHex(bgHex, fgHex, isDarkHex(bgHex) ? 0.075 : 0.045),
    border: rgbaFromHex(fgHex, isDarkHex(bgHex) ? 0.16 : 0.14),
  }
}

export function parseIdeaName(idea, fallback = '') {
  const raw = String(idea || '').trim()
  if (!raw) return { brand: fallback || 'Your Product', tagline: '' }
  const parts = raw.split(/\s+[—–\-:|·]\s+|\s*:\s*/).map((s) => s.trim()).filter(Boolean)
  if (parts.length > 1) {
    return { brand: parts[0].slice(0, 40), tagline: parts.slice(1).join(' — ') }
  }
  const words = raw.split(/\s+/).filter(Boolean)
  if (words.length <= 3) return { brand: raw, tagline: '' }
  return { brand: fallback || words.slice(0, 2).join(' '), tagline: raw }
}

export function extractPageBrand(meta = {}, direction = {}, fallbackTheme = null) {
  const fb = fallbackTheme || THEMES.find((t) => t.id === direction.theme) || THEMES[0]
  const samples = Array.isArray(meta.samples) ? meta.samples : []
  let accent = null
  // Prefer the largest saturated button background, then saturated link colors.
  const buttonBgs = samples
    .filter((s) => s.type === 'button' && s.bg)
    .map((s) => ({ raw: s.bg, area: Number(s.area) || 0, c: parseCssColor(s.bg) }))
    .filter((s) => s.c && s.c.a > 0.6 && saturation(s.c) > 0.28 && s.c.b !== 255 && !(s.c.r > 240 && s.c.g > 240 && s.c.b > 240))
    .sort((a, b) => b.area - a.area)
  if (buttonBgs.length) accent = rgbToHex(buttonBgs[0].c)
  if (!accent) {
    const linkCounts = new Map()
    for (const s of samples) {
      if (s.type !== 'link' || !s.color) continue
      const c = parseCssColor(s.color)
      if (!c || c.a < 0.6 || saturation(c) < 0.3) continue
      if (c.r > 240 && c.g > 240 && c.b > 240) continue
      const h = rgbToHex(c)
      linkCounts.set(h, (linkCounts.get(h) || 0) + 1)
    }
    const bestLink = [...linkCounts.entries()].sort((a, b) => b[1] - a[1])[0]
    if (bestLink) accent = bestLink[0]
  }
  const bg = meta.bodyBg && parseCssColor(meta.bodyBg)?.a > 0.5 ? meta.bodyBg : meta.htmlBg
  const theme = buildThemeFromColors({ bg, fg: meta.bodyColor, accent, fallback: fb })
  const title = String(meta.title || '').trim()
  const brandFromTitle = title.split(/\s+[—–\-:|·]\s+|\s*\|\s*/)[0].trim()
  const brandName = String(meta.siteName || brandFromTitle || title || '').trim().slice(0, 40) || 'Webpage'
  const cleanFont = (f) => String(f || '').split(',')[0].replace(/["']/g, '').trim() ? String(f || '').trim() : ''
  return {
    theme,
    brandName,
    title: title || brandName,
    description: String(meta.description || '').trim(),
    bodyFont: cleanFont(meta.bodyFont),
    displayFont: cleanFont(meta.h1Font) || cleanFont(meta.bodyFont),
  }
}

// ---------- generated landing page ----------

function esc(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;')
}

export function trimWords(text, maxWords = 22) {
  const words = String(text || '').replace(/\s+/g, ' ').trim().split(/\s+/).filter(Boolean)
  if (!words.length) return ''
  const clipped = words.length > maxWords ? words.slice(0, maxWords) : words
  let out = clipped.join(' ').replace(/[\s,;:—–-]+$/, '')
  if (words.length > maxWords) out = out.replace(/[.!?]+$/, '')
  return out
}

function sentence(text) {
  const t = trimWords(text, 40)
  if (!t) return ''
  return /[.!?]$/.test(t) ? t : `${t}.`
}

function headlineCase(text) {
  const t = String(text || '').trim()
  if (!t) return ''
  return t.charAt(0).toUpperCase() + t.slice(1)
}

function splitClauses(text, max = 3) {
  const parts = String(text || '')
    .split(/[.;!?]+|,\s+(?=(?:and|then|so|with|without|for|from|that|where|while|but)\b)/i)
    .map((s) => s.replace(/\s+/g, ' ').replace(/^[\s—–-]+|[\s—–-]+$/g, '').trim())
    .filter((s) => s.split(/\s+/).length >= 2)
  const uniq = []
  for (const p of parts) {
    if (!uniq.some((u) => u.toLowerCase() === p.toLowerCase())) uniq.push(p)
    if (uniq.length >= max) break
  }
  if (uniq.length < 2) {
    const words = String(text || '').trim().split(/\s+/).filter(Boolean)
    if (words.length >= 6) {
      const mid = Math.ceil(words.length / 2)
      return [words.slice(0, mid).join(' ').replace(/[,;:]$/, ''), words.slice(mid).join(' ').replace(/^[,;:]/, '')]
    }
  }
  return uniq
}

export function buildLandingContent({ spec = {}, direction = {}, repo = null } = {}) {
  const rawIdea = String(spec.idea || repo?.name || 'Your Product').trim()
  const parsed = parseIdeaName(rawIdea, repo?.name || '')
  const pc = spec.pageContent || {}
  const brand = String(pc.brand || parsed.brand || 'Product').trim()
  const tagline = String(pc.tagline || parsed.tagline || '').trim()
  const modeKey = String(spec.mode || '').toLowerCase()
  const mode = ['launch', 'feature', 'hackathon', 'walkthrough', 'tutorial', 'short'].includes(modeKey) ? modeKey : 'launch'
  const targetSec = Number(spec.lengthSec) || (modeKey === 'webpage' ? 36 : getVideoType(mode).defaultSec) || 36
  const audience = String(pc.audience || spec.audience || repo?.audience || 'teams that ship').trim()
  const ctaLabel = String(pc.cta || 'Get started').trim()
  // Build product-focused narrative copy (never the talking-head viral hooks).
  const cleanBrief = {
    idea: brand,
    audience,
    platform: 'the web',
    tone: spec.tone || 'clear and confident',
    goal: spec.goal || 'get started faster',
    lengthSec: targetSec,
    isDemo: true,
    url: spec.pageUrl || 'generated-landing-page',
    mode: 'launch',
  }
  let scenes = []
  try {
    scenes = generateScript(cleanBrief)
  } catch { scenes = [] }
  const revealScene = scenes.find((s) => s.role === 'Reveal') || scenes[2] || {}
  const middle = scenes.slice(1, Math.max(1, scenes.length - 1))
  const picked = middle.slice(0, 3)

  const heroTitle = String(
    pc.headline ||
    (tagline ? headlineCase(tagline) : headlineCase(revealScene.onScreenText || revealScene.headline || `Meet ${brand}`))
  ).replace(/[.!?]+$/, '')
  const heroSub = String(
    pc.sub ||
    spec.description ||
    repo?.description ||
    revealScene.text ||
    `${brand} turns scattered manual steps into one clean flow built for ${audience}.`
  ).trim()

  const featureTitles = [`Less busywork, more output`, `Meet ${brand}`, `Input in, finished result out`]
  const featureEyebrows = ['THE PROBLEM', 'THE PRODUCT', 'HOW IT WORKS']
  const featureBulletSets = [
    ['One place for the whole flow', 'No copy-paste between tools', 'Ready in seconds'],
    ['Structured input, clean output', 'Visible at every step', 'Built to repeat'],
    ['From raw input to final export', 'Handles the busywork', 'Shareable in one click'],
  ]
  const features = Array.isArray(pc.features) && pc.features.length
    ? pc.features.slice(0, 4).map((f, i) => ({
      eyebrow: f.eyebrow || `0${i + 1} · FEATURE`,
      title: f.title || f.heading || `Feature ${i + 1}`,
      body: f.body || '',
      bullets: Array.isArray(f.bullets) ? f.bullets : [],
      visual: f.visual || { kind: 'list', bullets: splitClauses(f.body || '', 3) },
    }))
    : picked.map((sc, i) => {
      const body = String(sc.text || sc.narration || '').trim()
      const title = String(featureTitles[i] || headlineCase(trimWords(body, 6))).replace(/[.!?]+$/, '')
      const tLines = Array.isArray(sc.terminalLines) ? sc.terminalLines : []
      const bullets = Array.isArray(sc.bullets) ? sc.bullets : []
      const nodes = Array.isArray(sc.nodes) ? sc.nodes : []
      let visual
      if (tLines.length) {
        visual = { kind: 'terminal', lines: tLines.slice(0, 6).map((l) => ({ kind: l.kind || 'out', text: String(l.text || '').slice(0, 68) })) }
      } else if (sc.stat && Number(sc.stat.value) > 0) {
        visual = { kind: 'stat', stat: sc.stat }
      } else if (nodes.length >= 2) {
        visual = { kind: 'chips', nodes: nodes.slice(0, 6) }
      } else {
        visual = { kind: 'list', bullets: (bullets.length ? bullets : (featureBulletSets[i] || splitClauses(body, 3))).slice(0, 4) }
      }
      return {
        eyebrow: `0${i + 1} · ${featureEyebrows[i] || String(sc.role || 'Feature').toUpperCase()}`,
        title,
        body,
        bullets: [],
        visual,
      }
    })

  const proofCells = Array.isArray(pc.proof) && pc.proof.length
    ? pc.proof.slice(0, 3).map((c) => ({ label: c.label || '', value: c.value || c.text || '' }))
    : (() => {
      const cells = features.slice(0, 3).map((f, i) => ({ label: `0${i + 1}`, value: f.title }))
      const fillers = [
        { label: 'Why', value: trimWords(heroSub, 8) },
        { label: 'Start with', value: ctaLabel },
      ]
      for (const filler of fillers) {
        if (cells.length >= 3) break
        cells.push(filler)
      }
      return cells
    })()

  const ctaHeading = String(pc.ctaHeading || `Try ${brand} today`).replace(/[.!?]+$/, '')
  const ctaBody = String(pc.ctaBody || `Start with one run and see how much faster the whole flow feels.`).trim()

  return {
    brand,
    initial: brand.replace(/[^a-z0-9]/gi, '').slice(0, 1).toUpperCase() || 'V',
    modeLabel: mode.toUpperCase(),
    directionName: direction.name || 'Editorial',
    hero: {
      eyebrow: `${mode.toUpperCase()} · ${String(direction.name || 'Live').toUpperCase()}`,
      title: heroTitle,
      sub: heroSub,
      primaryCta: ctaLabel,
      secondaryCta: 'See how it works',
      trust: [audience, tagline ? trimWords(tagline, 5) : 'one clean flow', ctaLabel].filter(Boolean),
    },
    features,
    proof: {
      eyebrow: 'AT A GLANCE',
      title: `${brand} in three lines`,
      cells: proofCells,
    },
    cta: {
      eyebrow: 'NEXT STEP',
      heading: ctaHeading,
      body: ctaBody,
      button: ctaLabel,
      foot: [brand, audience].filter(Boolean).join(' · '),
    },
    meta: {
      title: `${brand} — ${heroTitle}`,
      description: trimWords(heroSub, 24),
    },
  }
}

function renderHeroMock(content, theme, _direction) {
  const rows = [
    ['Idea', content.brand],
    ['Audience', trimWords(content.hero.trust[0] || 'teams that ship', 4)],
    ['Goal', trimWords(content.hero.trust[2] || 'ship faster', 4)],
  ]
  const swatches = [theme.bg, theme.fg, theme.accent, theme.muted]
    .map((c) => `<i style="background:${esc(c)}"></i>`).join('')
  return `<div class="card hero-mock">
    <div class="mock-head"><span class="dots"><i></i><i></i><i></i></span><span>creative brief</span><span class="mock-pill">${esc(content.directionName)}</span></div>
    <div class="mock-body">
      ${rows.map(([k, v]) => `<div class="mock-row"><span>${esc(k)}</span><strong>${esc(v)}</strong></div>`).join('')}
      <div class="bars"><i style="width:84%"></i><i style="width:62%"></i><i style="width:93%"></i></div>
      <div class="mock-foot"><span class="swatches">${swatches}</span><span class="mock-status"><b></b>ready to render</span></div>
    </div>
  </div>`
}

function renderFeatureVisual(feature, _index) {
  const v = feature.visual || {}
  if (v.kind === 'terminal' && Array.isArray(v.lines) && v.lines.length) {
    const lines = v.lines.map((l) => {
      const kind = l.kind === 'cmd' ? 'cmd' : (l.kind === 'err' ? 'err' : 'out')
      return `<div class="${kind}">${kind === 'cmd' ? '<span class="prompt">$</span> ' : ''}${esc(l.text)}</div>`
    }).join('')
    return `<div class="card visual-card"><div class="mock-head"><span class="dots"><i></i><i></i><i></i></span><span>terminal</span><span>live run</span></div><div class="terminal">${lines}</div></div>`
  }
  if (v.kind === 'stat' && v.stat) {
    const st = v.stat
    const value = `${st.prefix || ''}${st.value}${st.suffix || ''}`
    return `<div class="card visual-card"><div class="mock-head"><span class="dots"><i></i><i></i><i></i></span><span>measured</span><span>result</span></div><div class="stat-wrap"><div class="stat-big">${esc(value)}</div><div class="stat-cap">${esc(st.label || feature.title)}</div></div></div>`
  }
  if (v.kind === 'chips' && Array.isArray(v.nodes) && v.nodes.length) {
    return `<div class="card visual-card"><div class="mock-head"><span class="dots"><i></i><i></i><i></i></span><span>pipeline</span><span>${v.nodes.length} steps</span></div><div class="chips">${v.nodes.map((n, i) => `<span class="chip"><b>0${i + 1}</b>${esc(n)}</span>`).join('')}</div></div>`
  }
  const items = Array.isArray(v.bullets) && v.bullets.length ? v.bullets : (feature.bullets || [])
  const rows = (items.length ? items : splitClauses(feature.body, 3)).slice(0, 4)
  return `<div class="card visual-card"><div class="mock-head"><span class="dots"><i></i><i></i><i></i></span><span>${esc(feature.eyebrow)}</span><span>${String(rows.length).padStart(2, '0')} points</span></div><div class="highlight-list">
    ${rows.map((r, i) => `<div class="highlight-row"><b>0${i + 1}</b><span>${esc(r)}</span></div>`).join('')}
  </div></div>`
}

function directionBackdropCss(theme, direction) {
  const bg = theme.bg, fg = theme.fg, accent = theme.accent
  switch (direction.background) {
    case 'stripes':
      return `background-image:repeating-linear-gradient(135deg, ${rgbaFromHex(fg, 0.06)} 0 2px, transparent 2px 30px);`
    case 'dots':
      return `background-image:radial-gradient(${rgbaFromHex(fg, 0.13)} 1.3px, transparent 1.7px), radial-gradient(900px 520px at 78% 6%, ${rgbaFromHex(accent, 0.14)}, transparent 62%);background-size:26px 26px, 100% 100%;`
    case 'scanlines':
      return `background-image:repeating-linear-gradient(0deg, ${rgbaFromHex(fg, 0.05)} 0 1px, transparent 1px 4px), radial-gradient(1000px 600px at 85% 0%, ${rgbaFromHex(accent, 0.16)}, transparent 60%);`
    case 'blueprint':
      return `background-image:linear-gradient(${rgbaFromHex(accent, 0.1)} 1px, transparent 1px), linear-gradient(90deg, ${rgbaFromHex(accent, 0.1)} 1px, transparent 1px), radial-gradient(900px 560px at 12% 82%, ${rgbaFromHex(accent, 0.12)}, transparent 60%);background-size:44px 44px, 44px 44px, 100% 100%;`
    case 'gradient-mesh':
      return `background-image:radial-gradient(760px 520px at 86% 10%, ${rgbaFromHex(accent, 0.34)}, transparent 64%), radial-gradient(700px 520px at 6% 82%, ${rgbaFromHex(accent, 0.2)}, transparent 62%), radial-gradient(600px 400px at 55% 45%, ${rgbaFromHex(fg, 0.07)}, transparent 70%);`
    case 'sunburst':
      return `background-image:repeating-conic-gradient(from 208deg at 86% -8%, ${rgbaFromHex(accent, 0.11)} 0deg 7deg, transparent 7deg 17deg), radial-gradient(760px 520px at 84% 0%, ${rgbaFromHex(accent, 0.3)}, transparent 60%);`
    case 'blocks':
      return `background-image:linear-gradient(118deg, transparent 0 68%, ${rgbaFromHex(accent, 0.1)} 68% 100%), radial-gradient(700px 480px at 8% 12%, ${rgbaFromHex(accent, 0.16)}, transparent 60%);`
    case 'paper':
      return `background-image:radial-gradient(900px 620px at 82% 4%, ${rgbaFromHex(accent, 0.13)}, transparent 62%), repeating-linear-gradient(0deg, ${rgbaFromHex(fg, 0.026)} 0 1px, transparent 1px 5px);`
    case 'vignette':
      return `background-image:radial-gradient(1100px 760px at 50% 18%, ${rgbaFromHex(accent, 0.13)}, transparent 62%), radial-gradient(140% 110% at 50% 50%, transparent 52%, ${rgbaFromHex(bg === '#000000' ? '#000000' : fg, 0.2)} 100%);`
    default:
      return `background-image:radial-gradient(960px 620px at 86% 0%, ${rgbaFromHex(accent, 0.14)}, transparent 62%);`
  }
}

export function renderLandingHtml({ content, theme, direction = {}, spec: _spec = {} }) {
  const t = theme
  const dir = direction || {}
  const cs = String(dir.cardStyle || 'rounded')
  const radiusSm = cs === 'sharp' || cs === 'brutal' ? '0px' : cs === 'glass' ? '14px' : cs === 'terminal' ? '4px' : cs === 'editorial' ? '2px' : cs === 'paper' ? '8px' : '12px'
  const radiusLg = cs === 'sharp' || cs === 'brutal' ? '0px' : cs === 'glass' ? '22px' : cs === 'terminal' ? '6px' : cs === 'editorial' ? '3px' : cs === 'paper' ? '12px' : '18px'
  const btnInk = isDarkHex(t.accent) ? '#ffffff' : '#0b0b0c'
  const cardStyles = {
    brutal: `border:2.5px solid ${t.fg};box-shadow:8px 8px 0 ${t.accent};`,
    sharp: `border:1px solid ${t.border};box-shadow:none;`,
    terminal: `border:1px solid ${rgbaFromHex(t.accent, 0.45)};box-shadow:0 0 0 1px ${rgbaFromHex(t.fg, 0.06)}, 0 26px 60px rgba(0,0,0,0.35);`,
    editorial: `border:1px solid ${t.border};box-shadow:0 20px 54px ${rgbaFromHex(t.fg, 0.08)};`,
    glass: `border:1px solid ${rgbaFromHex(t.fg, 0.2)};box-shadow:0 24px 60px rgba(0,0,0,0.28);background-image:linear-gradient(155deg, ${rgbaFromHex('#ffffff', isDarkHex(t.bg) ? 0.09 : 0.4)}, transparent 58%);`,
    paper: `border:1px solid ${t.border};box-shadow:4px 6px 0 ${rgbaFromHex(t.fg, 0.1)};`,
    rounded: `border:1px solid ${t.border};box-shadow:0 22px 54px rgba(0,0,0,0.16);`,
  }
  const backdrop = directionBackdropCss(t, dir)
  const upper = dir.uppercase ? 'uppercase' : 'none'
  const track = dir.displayTracking || '0px'
  const displayFont = dir.displayFont || 'Georgia, "Times New Roman", serif'
  const bodyFont = dir.bodyFont || '"Segoe UI", system-ui, sans-serif'
  const monoFont = dir.monoFont || '"Consolas", "Courier New", monospace'
  const hero = content.hero

  const featureHtml = content.features.map((f, i) => {
    const bulletsHtml = f.bullets && f.bullets.length
      ? `<ul>${f.bullets.slice(0, 4).map((b) => `<li>${esc(b)}</li>`).join('')}</ul>`
      : ''
    return `<section class="feature${i % 2 === 1 ? ' flip' : ''}" data-section="feature-${i + 1}">
      <div class="feature-copy">
        <span class="eyebrow">${esc(f.eyebrow)}</span>
        <h2>${esc(f.title)}</h2>
        <p>${esc(f.body)}</p>
        ${bulletsHtml}
      </div>
      <div class="feature-visual">${renderFeatureVisual(f, i)}</div>
    </section>`
  }).join('\n')

  const proofCells = content.proof.cells.map((c) => `<div class="proof-cell" data-cell><small>${esc(c.label)}</small><strong>${esc(c.value)}</strong></div>`).join('')
  const trustHtml = hero.trust.map((v) => `<span>${esc(v)}</span>`).join('')

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(content.meta.title)}</title>
<meta name="description" content="${esc(content.meta.description)}">
<meta property="og:site_name" content="${esc(content.brand)}">
<style>
:root{
  --bg:${t.bg};--fg:${t.fg};--accent:${t.accent};--muted:${t.muted};--surface:${t.surface || t.bg};--border:${t.border || 'rgba(128,128,128,0.18)'};
  --btn-ink:${btnInk};--radius:${radiusSm};--radius-lg:${radiusLg};--display:${displayFont};--body:${bodyFont};--mono:${monoFont};--track:${track};
  --card:${cardStyles[cs] || cardStyles.rounded}
}
*{box-sizing:border-box}
html{scroll-behavior:auto}
body{margin:0;background-color:var(--bg);color:var(--fg);font-family:var(--body);-webkit-font-smoothing:antialiased;overflow-x:hidden;${backdrop}}
main{position:relative;z-index:1;display:block}
section{width:100%;padding:84px max(72px,calc((100vw - 1140px)/2));position:relative}
.hero{min-height:100vh;display:flex;flex-direction:column;justify-content:center;padding-top:28px;padding-bottom:72px}
.nav{display:flex;align-items:center;justify-content:space-between;gap:24px;margin-bottom:58px}
.brand{display:flex;align-items:center;gap:12px;font-family:var(--display);font-weight:800;font-size:20px;letter-spacing:var(--track);text-transform:${upper}}
.brand-mark{width:34px;height:34px;border-radius:var(--radius);background:var(--accent);color:var(--btn-ink);display:grid;place-items:center;font-size:16px;font-weight:900;line-height:1}
.nav-links{display:flex;gap:26px;align-items:center;font-size:14px;font-weight:600;color:var(--muted)}
.nav-links a{color:inherit;text-decoration:none}
.nav-links a.nav-cta{color:var(--btn-ink);background:var(--accent);padding:9px 17px;border-radius:999px;font-weight:700}
.hero-grid{display:grid;grid-template-columns:1.04fr .96fr;gap:64px;align-items:center}
.eyebrow{display:inline-flex;align-items:center;gap:10px;font-family:var(--mono);font-size:12px;font-weight:700;letter-spacing:1.6px;text-transform:uppercase;color:var(--accent)}
.eyebrow::before{content:"";width:26px;height:2px;background:var(--accent)}
h1,.feature h2,.proof h2,.cta h2{font-family:var(--display);font-weight:900;letter-spacing:var(--track);text-transform:${upper};text-wrap:balance}
h1{font-size:clamp(44px,5.9vw,86px);line-height:.98;margin:22px 0 22px;max-width:13ch}
.lede{font-size:clamp(18px,1.45vw,22px);line-height:1.52;color:var(--muted);max-width:45ch;margin:0 0 32px}
.actions{display:flex;gap:14px;flex-wrap:wrap;margin-bottom:34px}
.btn{display:inline-flex;align-items:center;justify-content:center;height:52px;padding:0 27px;border-radius:999px;font-weight:700;font-size:16px;text-decoration:none;border:1.5px solid transparent;font-family:var(--body)}
.btn-primary{background:var(--accent);color:var(--btn-ink)}
.btn-ghost{border-color:var(--border);color:var(--fg);background:transparent}
.trust{display:flex;flex-wrap:wrap;gap:8px 20px;font-family:var(--mono);font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:var(--muted)}
.trust span{display:flex;align-items:center;gap:8px}
.trust span::before{content:"";width:6px;height:6px;border-radius:50%;background:var(--accent)}
.card{background:var(--surface);border-radius:var(--radius-lg);overflow:hidden;${cardStyles[cs] || cardStyles.rounded}}
.mock-head{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:15px 20px;border-bottom:1px solid var(--border);font-family:var(--mono);font-size:11px;letter-spacing:1.3px;text-transform:uppercase;color:var(--muted)}
.dots{display:flex;gap:6px}.dots i{width:9px;height:9px;border-radius:50%;background:var(--border)}.dots i:first-child{background:var(--accent)}
.mock-pill{border:1px solid var(--border);border-radius:999px;padding:3px 9px;color:var(--fg)}
.mock-body{padding:24px}
.mock-row{display:flex;justify-content:space-between;gap:18px;padding:13px 0;border-bottom:1px dashed var(--border);font-size:14px;color:var(--muted)}
.mock-row strong{color:var(--fg);font-weight:600;text-align:right}
.bars{display:grid;gap:10px;margin-top:22px}
.bars i{display:block;height:8px;border-radius:99px;background:linear-gradient(90deg,var(--accent),${rgbaFromHex(t.accent, 0.3)})}
.mock-foot{display:flex;justify-content:space-between;align-items:center;margin-top:24px;font-family:var(--mono);font-size:11px;text-transform:uppercase;letter-spacing:1px;color:var(--muted)}
.swatches{display:flex;gap:7px}.swatches i{width:18px;height:18px;border-radius:50%;border:1px solid var(--border);display:block}
.mock-status{display:flex;align-items:center;gap:7px}.mock-status b{width:8px;height:8px;border-radius:50%;background:var(--accent);display:block}
.feature{display:grid;grid-template-columns:1fr 1fr;gap:70px;align-items:center;align-content:center;min-height:100vh;border-top:1px solid var(--border)}
.feature.flip .feature-copy{order:2}.feature.flip .feature-visual{order:1}
.feature h2{font-size:clamp(34px,4vw,58px);line-height:1.02;margin:16px 0 18px;max-width:14ch}
.feature p{font-size:18px;line-height:1.6;color:var(--muted);max-width:46ch;margin:0 0 24px}
.feature ul{list-style:none;padding:0;margin:0;display:grid;gap:12px}
.feature li{display:flex;gap:12px;font-size:16px;line-height:1.45;color:var(--fg)}
.feature li::before{content:"";width:8px;height:8px;margin-top:7px;background:var(--accent);flex:0 0 auto;border-radius:${cs === 'rounded' || cs === 'glass' ? '50%' : '0'}}
.visual-card .mock-head{justify-content:space-between}
.highlight-list{padding:10px 24px}
.highlight-row{display:flex;gap:16px;padding:17px 0;border-bottom:1px solid var(--border);font-size:15px;line-height:1.42;color:var(--fg)}
.highlight-row:last-child{border-bottom:0}
.highlight-row b{font-family:var(--mono);color:var(--accent);font-size:12px;letter-spacing:.08em;padding-top:3px;flex:0 0 auto}
.terminal{padding:22px 24px;font-family:var(--mono);font-size:13px;line-height:1.75}
.terminal .cmd{color:var(--accent);font-weight:700}.terminal .out{color:var(--muted)}.terminal .err{color:#ff6b5a}
.terminal .prompt{opacity:.65}
.stat-wrap{padding:34px 28px 30px;text-align:center}
.stat-big{font-family:var(--display);font-size:clamp(64px,6.6vw,104px);font-weight:900;color:var(--accent);line-height:1;letter-spacing:var(--track)}
.stat-cap{margin-top:12px;font-family:var(--mono);font-size:12px;letter-spacing:.1em;text-transform:uppercase;color:var(--muted)}
.chips{display:flex;flex-wrap:wrap;gap:10px;padding:24px}
.chip{display:inline-flex;gap:8px;align-items:center;padding:9px 13px;border:1px solid var(--border);border-radius:999px;font-family:var(--mono);font-size:12px;color:var(--fg)}
.chip b{color:var(--accent);font-weight:700}
.proof{min-height:100vh;display:flex;flex-direction:column;justify-content:center;border-top:1px solid var(--border);border-bottom:1px solid var(--border)}
.proof h2{font-size:clamp(30px,3.4vw,48px);line-height:1.04;margin:14px 0 32px}
.proof-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:18px}
.proof-cell{padding:26px;border:1px solid var(--border);border-radius:var(--radius-lg);background:var(--surface)}
.proof-cell small{display:block;font-family:var(--mono);font-size:11px;letter-spacing:.14em;text-transform:uppercase;color:var(--accent);margin-bottom:12px}
.proof-cell strong{display:block;font-family:var(--display);font-weight:800;font-size:clamp(20px,2vw,30px);line-height:1.16;letter-spacing:var(--track)}
.cta{text-align:center;min-height:100vh;display:flex;flex-direction:column;justify-content:center;align-items:center;padding-top:96px;padding-bottom:60px}
.cta .eyebrow{justify-content:center}
.cta h2{font-size:clamp(40px,5.4vw,80px);line-height:1;margin:18px 0 20px;max-width:16ch}
.cta p{font-size:19px;line-height:1.55;color:var(--muted);max-width:50ch;margin:0 0 32px}
.cta .btn{height:58px;padding:0 34px;font-size:17px}
.foot{margin-top:52px;font-family:var(--mono);font-size:11px;letter-spacing:.12em;text-transform:uppercase;color:var(--muted)}
@media (max-width:820px){
  section{padding:44px 24px}
  .hero{min-height:100vh;padding-top:18px;padding-bottom:40px}
  .nav{margin-bottom:30px}.nav-links a:not(.nav-cta){display:none}
  .hero-grid,.feature{grid-template-columns:1fr;gap:26px;align-content:center}
  .feature{min-height:100vh;padding-top:44px;padding-bottom:44px}
  .feature.flip .feature-copy{order:1}.feature.flip .feature-visual{order:2}
  h1{font-size:clamp(34px,10vw,48px);max-width:12ch;margin:14px 0 14px}
  .lede{font-size:15px;margin-bottom:22px}
  .actions{margin-bottom:22px}.btn{height:44px;padding:0 20px;font-size:14px}
  .trust{font-size:10px}
  .proof{justify-content:center;padding-top:56px;padding-bottom:140px}
  .proof-grid{grid-template-columns:1fr;gap:12px}
  .proof h2{margin:10px 0 20px}
  .proof-cell{padding:16px 20px}
  .cta{min-height:100vh;padding-top:52px;padding-bottom:42px}
  .cta h2{font-size:clamp(30px,8.6vw,42px)}
  .cta p{font-size:16px}
  .feature h2{font-size:clamp(26px,7.2vw,36px);margin:10px 0 12px}
  .feature p{font-size:15px;margin-bottom:14px}
  .feature li{font-size:14px}
  .mock-body{padding:18px}
  .stat-wrap{padding:24px 20px 22px}
  .highlight-row{font-size:14px;padding:13px 0}
  .foot{margin-top:26px}
}
</style>
</head>
<body class="vibe-${esc(dir.id || 'classic')} cs-${esc(cs)}">
<main>
  <section class="hero" data-section="hero">
    <nav class="nav">
      <span class="brand"><span class="brand-mark">${esc(content.initial)}</span>${esc(content.brand)}</span>
      <span class="nav-links">
        <a href="#features">Features</a>
        <a href="#proof">Why</a>
        <a class="nav-cta" href="#cta">${esc(hero.primaryCta)}</a>
      </span>
    </nav>
    <div class="hero-grid">
      <div class="hero-copy">
        <span class="eyebrow">${esc(hero.eyebrow)}</span>
        <h1>${esc(hero.title)}</h1>
        <p class="lede">${esc(hero.sub)}</p>
        <div class="actions">
          <a class="btn btn-primary" href="#cta">${esc(hero.primaryCta)}</a>
          <a class="btn btn-ghost" href="#features">${esc(hero.secondaryCta)}</a>
        </div>
        <div class="trust">${trustHtml}</div>
      </div>
      <div class="hero-visual">${renderHeroMock(content, t, dir)}</div>
    </div>
  </section>
  <div id="features"></div>
${featureHtml}
  <section class="proof" id="proof" data-section="proof">
    <span class="eyebrow">${esc(content.proof.eyebrow)}</span>
    <h2>${esc(content.proof.title)}</h2>
    <div class="proof-grid">${proofCells}</div>
  </section>
  <section class="cta" id="cta" data-section="cta">
    <span class="eyebrow">${esc(content.cta.eyebrow)}</span>
    <h2>${esc(content.cta.heading)}</h2>
    <p>${esc(content.cta.body)}</p>
    <a class="btn btn-primary" href="#cta">${esc(content.cta.button)}</a>
    <div class="foot">${esc(content.cta.foot)}</div>
  </section>
</main>
</body>
</html>
`
}

// ---------- section extraction helpers ----------

export function classifySection(section = {}, index = 0, total = 1) {
  const hint = String(section.kindHint || '').toLowerCase()
  if (hint.startsWith('feature')) return 'feature'
  if (['hero', 'proof', 'cta', 'stats', 'pricing', 'footer'].includes(hint)) return hint
  if (index === 0 || section.hasH1) return 'hero'
  const text = `${section.heading || ''} ${(section.paragraphs || []).join(' ')} ${(section.buttons || []).join(' ')}`.toLowerCase()
  if (section.tag === 'footer' || /©|copyright|all rights reserved/.test(text)) return 'footer'
  if (/\b(pricing|per month|\/mo|plans?|billing)\b/.test(text)) return 'pricing'
  if (Array.isArray(section.stats) && section.stats.length >= 2) return 'stats'
  if (/\b(get started|try (it )?free|sign up|book a demo|start free|download now|install now)\b/.test(text) && index >= total - 2) return 'cta'
  if ((section.buttons || []).length && index === total - 1 && (section.paragraphs || []).length <= 2) return 'cta'
  if ((section.bullets || []).length >= 2 || /\b(features?|how it works|workflow|capabilities)\b/.test(text)) return 'feature'
  return 'content'
}

export function narrationForSection(section = {}, ctx = {}) {
  const { index = 0, brand = '', kind = 'content' } = ctx
  const heading = String(section.heading || '').replace(/\s+/g, ' ').replace(/[.!?]+$/, '').trim()
  const paras = (section.paragraphs || []).map((p) => String(p || '').trim()).filter((p) => p && !/^(skip to|cookie|menu|toggle nav)/i.test(p))
  const bullets = (section.bullets || []).map((b) => String(b || '').trim()).filter(Boolean)
  const buttons = (section.buttons || []).map((b) => String(b || '').trim()).filter((b) => b && !/^(learn more|see how it works|read more|menu)$/i.test(b))
  const cells = Array.isArray(section.cells) ? section.cells.filter((c) => c && (c.value || c.label)) : []
  const stats = (section.stats || []).map((s) => String(s || '').trim()).filter(Boolean)

  let parts = []
  const finish = (maxWords) => {
    const cleanParts = parts.map((p) => String(p || '').trim().replace(/[.!?]+$/, '')).filter(Boolean)
    return sentence(trimWords(cleanParts.join('. '), maxWords))
  }
  if (index === 0 || kind === 'hero') {
    const title = heading || brand || 'Welcome'
    const sub = paras[0] || bullets[0] || ''
    const hay = `${title} ${sub}`.toLowerCase()
    if (brand && !hay.includes(brand.toLowerCase())) parts.push(brand)
    parts.push(title)
    if (sub) parts.push(sub)
    return finish(20)
  }
  if (kind === 'cta') {
    if (heading) parts.push(heading)
    if (paras[0]) parts.push(paras[0])
    if (buttons[0]) parts.push(`${buttons[0]}`)
    return finish(18)
  }
  if (kind === 'proof' || kind === 'stats') {
    if (heading) parts.push(heading)
    if (cells.length) {
      parts.push(cells.slice(0, 3).map((c) => `${c.label ? `${c.label}: ` : ''}${c.value}`).join('. '))
    } else if (stats.length) {
      parts.push(stats.slice(0, 4).join(', '))
    } else if (bullets.length) {
      parts.push(bullets.slice(0, 4).join(', '))
    } else if (paras[0]) {
      parts.push(paras[0])
    }
    return finish(18)
  }
  // feature / pricing / content
  if (heading) parts.push(heading)
  if (bullets.length >= 2) parts.push(bullets.slice(0, 3).join(', '))
  else if (paras[0]) parts.push(paras[0])
  else if (bullets[0]) parts.push(bullets[0])
  else if (paras[1]) parts.push(paras[1])
  if (!parts.length) parts.push(brand || 'This section')
  return finish(21)
}

function shortOnScreen(text, maxWords = 10) {
  const t = String(text || '').replace(/\s+/g, ' ').replace(/[.!?]+$/, '').trim()
  const words = t.split(/\s+/).filter(Boolean)
  return words.length > maxWords ? `${words.slice(0, maxWords).join(' ')}…` : t
}

export function buildPageStoryboard(pageInfo = {}, spec = {}, opts = {}) {
  const format = normalizeFormat(opts.format || spec.format || '16:9')
  const quality = resolveQuality(opts.quality || spec.quality || '720p')
  const rate = Number(opts.rate) || 1.02
  const [W, H] = videoSize(format, quality)
  const brand = pageInfo.brandName || parseIdeaName(spec.idea || '').brand || 'Webpage'
  const all = Array.isArray(pageInfo.sections) ? pageInfo.sections : []
  const classified = all
    .map((sec, i) => ({ ...sec, kind: classifySection(sec, i, all.length) }))
    .filter((sec) => sec.kind !== 'footer' && !(sec.heading || '').match(/^©/))

  const targetSec = Number(spec.lengthSec) || 36
  const targetScenes = Math.max(3, Math.min(7, Math.round(targetSec / 6.5)))
  let chosen = classified
  if (classified.length > targetScenes) {
    const scored = classified.map((sec, i) => ({
      sec,
      i,
      score: (i === 0 ? 120 : 0)
        + (i === classified.length - 1 ? 100 : 0)
        + ({ hero: 110, feature: 78, stats: 88, proof: 86, pricing: 80, cta: 92, content: 46 }[sec.kind] || 40)
        + Math.min(8, String(sec.heading || '').split(/\s+/).filter(Boolean).length ? 5 : 0)
        + Math.min(6, Math.floor((sec.wordCount || 0) / 30)),
    }))
    const keep = new Set()
    keep.add(scored[0].i)
    keep.add(scored[scored.length - 1].i)
    const middle = scored.slice(1, -1).sort((a, b) => b.score - a.score || a.i - b.i)
    for (const m of middle) {
      if (keep.size >= targetScenes) break
      keep.add(m.i)
    }
    chosen = scored.filter((s) => keep.has(s.i)).sort((a, b) => a.i - b.i).map((s) => s.sec)
  }
  if (!chosen.length) throw new Error('No visible page sections found to build a video from.')

  const isTall = (sec) => {
    const w = Number(sec.pxWidth) || 1
    const h = Number(sec.pxHeight) || 1
    return (h / w) > (H / W) * 1.02
  }
  const scenes = []
  let prevShot = ''
  for (let i = 0; i < chosen.length; i++) {
    const sec = chosen[i]
    const kind = sec.kind || 'content'
    const narration = narrationForSection(sec, { index: i, total: chosen.length, brand, kind })
    const heading = String(sec.heading || '').trim() || brand
    const tall = isTall(sec)
    let shot
    if (i === 0) shot = 'page-hero'
    else if (i === chosen.length - 1) shot = prevShot === 'page-hero' ? 'page-zoom' : 'page-hero'
    else {
      const pref = tall ? ['page-scroll', 'page-zoom', 'page-pan'] : ['page-zoom', 'page-pan', 'page-scroll']
      shot = pref.find((s) => s !== prevShot) || 'page-zoom'
    }
    prevShot = shot
    const role = i === 0 ? 'Hook' : (i === chosen.length - 1 ? 'CTA' : (kind === 'stats' || kind === 'proof' || kind === 'pricing' ? 'Proof' : 'Point'))
    const dur = Math.max(2.2, Number(estimateSeconds(narration, rate).toFixed(2)))
    scenes.push({
      id: `page-${i + 1}`,
      role,
      step: `${String(i + 1).padStart(2, '0')} · ${String(kind).toUpperCase()}`,
      goal: `Show the real ${kind} section from the live webpage`,
      shot,
      headline: heading,
      onScreenText: shortOnScreen(heading, 10),
      narration,
      text: narration,
      visual: `Webpage ${kind} section: ${heading}`,
      evidence: {
        kind: 'page-section',
        source: `page:${kind}${sec.id ? `#${sec.id}` : ''}${sec.heading ? ` — ${String(sec.heading).slice(0, 48)}` : ''}`,
      },
      camera: { type: shot.replace('page-', ''), scale: shot === 'page-zoom' ? 1.12 : 1.05, easing: 'easeInOut' },
      transition: i === 0 || i === chosen.length - 1 ? 'fade' : 'pan-slide',
      duration: dur,
      pageMotion: shot,
      customImage: sec.imagePath,
      pageSection: {
        kind,
        heading: String(sec.heading || '').slice(0, 120),
        sourceUrl: pageInfo.sourceUrl || pageInfo.url || '',
        pxWidth: Number(sec.pxWidth) || 0,
        pxHeight: Number(sec.pxHeight) || 0,
      },
    })
  }
  return scenes
}

// Alias used by CLI
export const buildPageScenes = buildPageStoryboard

// ---------- live page capture ----------

async function readPageMeta(page) {
  return page.evaluate(() => {
    const clean = (s) => String(s || '').replace(/\s+/g, ' ').trim()
    const bs = getComputedStyle(document.body)
    const hs = getComputedStyle(document.documentElement)
    const h1 = document.querySelector('h1')
    const h1s = h1 ? getComputedStyle(h1) : null
    const samples = []
    let idx = 0
    document.querySelectorAll('button, a, [role="button"]').forEach((el) => {
      if (idx++ > 140) return
      const r = el.getBoundingClientRect()
      if (r.width < 22 || r.height < 16) return
      const s = getComputedStyle(el)
      samples.push({
        type: el.tagName === 'A' ? 'link' : 'button',
        bg: s.backgroundColor,
        color: s.color,
        border: s.borderColor,
        area: Math.round(r.width * r.height),
      })
    })
    return {
      title: clean(document.title),
      description: clean(document.querySelector('meta[name="description"]')?.content || document.querySelector('meta[property="og:description"]')?.content || ''),
      siteName: clean(document.querySelector('meta[property="og:site_name"]')?.content || ''),
      bodyBg: bs.backgroundColor,
      htmlBg: hs.backgroundColor,
      bodyColor: bs.color,
      bodyFont: bs.fontFamily,
      h1Font: h1s ? h1s.fontFamily : '',
      url: location.href,
      samples: samples.slice(0, 120),
    }
  })
}

async function collectSections(page, pageTitle) {
  return page.evaluate((docTitle) => {
    const clean = (s) => String(s || '').replace(/\s+/g, ' ').trim()
    const uniq = (arr) => {
      const seen = new Set()
      const out = []
      for (const x of arr) {
        const k = String(x || '').toLowerCase()
        if (!k || seen.has(k)) continue
        seen.add(k)
        out.push(x)
      }
      return out
    }
    const visible = (el) => {
      const r = el.getBoundingClientRect()
      const s = getComputedStyle(el)
      return r.width >= 260 && r.height >= 90 && s.display !== 'none' && s.visibility !== 'hidden' && parseFloat(s.opacity || '1') > 0.05
    }
    let nodes = Array.from(document.querySelectorAll('section, [data-section], header, footer, main > article')).filter(visible)
    nodes = nodes.filter((n) => !nodes.some((o) => o !== n && o.contains(n)))
    if (nodes.length < 2) {
      const root = document.querySelector('main') || document.body
      const kids = Array.from(root.children).filter(visible)
      if (kids.length >= 2) {
        const expanded = []
        for (const k of kids) {
          const inner = Array.from(k.querySelectorAll(':scope > section, :scope > div > section')).filter(visible)
          if (inner.length >= 2) expanded.push(...inner)
          else if (k.tagName !== 'STYLE' && k.tagName !== 'SCRIPT') expanded.push(k)
        }
        nodes = expanded
      }
    }
    const result = []
    let secIdx = 0
    for (const el of nodes) {
      if (el.tagName === 'SECTION' && !el.innerText.trim()) continue
      const r = el.getBoundingClientRect()
      const headingEl = el.querySelector('h1') || el.querySelector('h2') || el.querySelector('[class*="headline" i], [class*="title" i]')
      const heading = clean(headingEl ? headingEl.innerText : '').slice(0, 140)
      const paras = uniq(Array.from(el.querySelectorAll('p'))
        .map((p) => clean(p.innerText))
        .filter((t) => t.length >= 14 && t.length <= 320)).slice(0, 4).map((t) => t.slice(0, 240))
      const bullets = uniq(Array.from(el.querySelectorAll('li, h3, h4'))
        .map((li) => clean(li.innerText))
        .filter((t) => t.length >= 2 && t.length <= 110)).slice(0, 6)
      const buttons = uniq(Array.from(el.querySelectorAll('a, button'))
        .map((b) => clean(b.innerText))
        .filter((t) => t.length >= 2 && t.length <= 36)).slice(0, 6)
      const cells = Array.from(el.querySelectorAll('[data-cell]')).slice(0, 4).map((c) => {
        const label = clean(c.querySelector('small, .label, [class*="label" i]')?.innerText || '')
        const value = clean(c.querySelector('strong, .value, b')?.innerText || '')
        return { label, value }
      }).filter((c) => c.label || c.value)
      const innerText = clean(el.innerText)
      const stats = uniq((innerText.match(/\b\d[\d.,]*\s*(?:[x%+kKmM]|million|billion|hours?|minutes?|days?|seconds?|users?|teams?)\b/g) || []).map(clean)).slice(0, 4)
      const dataSec = el.getAttribute('data-section') || ''
      el.setAttribute('data-vidsmith-sec', String(secIdx))
      result.push({
        index: secIdx,
        tag: el.tagName.toLowerCase(),
        id: el.id || '',
        kindHint: dataSec,
        heading,
        hasH1: Boolean(el.querySelector('h1')),
        paragraphs: paras,
        bullets,
        buttons,
        cells,
        stats,
        wordCount: innerText ? innerText.split(/\s+/).length : 0,
        width: Math.round(r.width),
        height: Math.round(r.height),
        absTop: Math.round(r.top + window.scrollY),
        isFooter: el.tagName === 'FOOTER',
      })
      secIdx++
    }
    // Fallback: slice the page into viewport-height bands if no section structure exists
    if (result.length < 2) {
      const doc = document.documentElement
      const vh = window.innerHeight || 720
      const totalH = Math.max(doc.scrollHeight, document.body.scrollHeight)
      const bands = Math.max(2, Math.min(6, Math.round(totalH / (vh * 0.9))))
      result.length = 0
      for (let i = 0; i < bands; i++) {
        const top = Math.round((totalH - vh) * (i / Math.max(1, bands - 1)))
        result.push({
          index: i, tag: 'div', id: '', kindHint: i === 0 ? 'hero' : (i === bands - 1 ? 'cta' : ''),
          heading: i === 0 ? (docTitle || clean(document.querySelector('h1')?.innerText || '')) : '',
          hasH1: i === 0, paragraphs: i === 0 ? uniq([clean(document.querySelector('h1')?.innerText || ''), clean(document.querySelector('p')?.innerText || '')].filter(Boolean)) : [],
          bullets: [], buttons: [], cells: [], stats: [], wordCount: 40,
          width: window.innerWidth, height: vh, absTop: top, isFooter: false, virtual: true,
        })
      }
    }
    return result
  }, pageTitle || '')
}

export async function capturePageSections({ url = '', htmlPath = '', outShotsDir, format = '16:9', quality = '720p', timeoutMs = 30000 } = {}) {
  if (!outShotsDir) throw new Error('capturePageSections requires outShotsDir')
  await mkdir(outShotsDir, { recursive: true })
  const view = pageViewport(format, quality)
  const targetUrl = url || (htmlPath ? pathToFileURL(resolve(htmlPath)).href : '')
  if (!targetUrl) throw new Error('No page URL or HTML file to capture.')
  const browser = await launchBrowser()
  try {
    const context = await browser.newContext({
      viewport: { width: view.vw, height: view.vh },
      deviceScaleFactor: view.dsf,
      reducedMotion: 'no-preference',
    })
    const page = await context.newPage()
    await page.goto(targetUrl, { waitUntil: 'networkidle', timeout: timeoutMs }).catch(() =>
      page.goto(targetUrl, { waitUntil: 'load', timeout: timeoutMs }))
    await page.addStyleTag({ content: PAGE_HIDE_CSS }).catch(() => {})
    // Flatten fixed/sticky headers so they never overlap section screenshots mid-scroll.
    await page.evaluate(() => {
      for (const el of document.querySelectorAll('header, nav, [role="banner"], [role="navigation"]')) {
        const s = getComputedStyle(el)
        if (s.position === 'fixed' || s.position === 'sticky') {
          el.style.setProperty('position', 'relative', 'important')
          el.style.setProperty('top', 'auto', 'important')
          el.style.setProperty('bottom', 'auto', 'important')
        }
      }
    }).catch(() => {})
    await page.evaluate(() => document.fonts?.ready).catch(() => {})
    await page.waitForTimeout(300)
    // scroll through once to trigger lazy images / reveal animations
    await page.evaluate(async () => {
      const h = document.documentElement.scrollHeight
      const step = Math.max(320, Math.round(window.innerHeight * 0.85))
      for (let y = 0; y < h; y += step) {
        window.scrollTo(0, y)
        await new Promise((r) => setTimeout(r, 50))
      }
      window.scrollTo(0, 0)
      await new Promise((r) => setTimeout(r, 100))
    }).catch(() => {})
    await page.waitForTimeout(180)

    const meta = await readPageMeta(page)
    const raw = await collectSections(page, meta.title)
    const filtered = raw.filter((s) => !(s.isFooter && s.wordCount < 26))

    const media = []
    for (const sec of filtered) {
      const n = media.length + 1
      const imagePath = join(outShotsDir, `section-${String(n).padStart(2, '0')}.png`)
      let captured = false
      if (!sec.virtual) {
        const loc = page.locator(`[data-vidsmith-sec="${sec.index}"]`)
        await loc.scrollIntoViewIfNeeded({ timeout: 4000 }).catch(() => {})
        await page.waitForTimeout(140)
        await loc.screenshot({ path: imagePath, animations: 'disabled', timeout: 20000 }).catch(() => {})
        captured = existsSync(imagePath)
      }
      if (!captured) {
        const clipH = Math.max(120, Math.min(sec.height || view.vh, 5000))
        await page.screenshot({
          path: imagePath,
          clip: { x: 0, y: Math.max(0, sec.absTop), width: view.vw, height: clipH },
          fullPage: true,
          animations: 'disabled',
        }).catch(() => {})
        captured = existsSync(imagePath)
      }
      if (!captured) continue
      const std = {
        index: media.length,
        id: sec.id || '',
        tag: sec.tag,
        kindHint: sec.kindHint || '',
        heading: sec.heading || '',
        hasH1: Boolean(sec.hasH1),
        paragraphs: sec.paragraphs || [],
        bullets: sec.bullets || [],
        buttons: sec.buttons || [],
        cells: sec.cells || [],
        stats: sec.stats || [],
        wordCount: sec.wordCount || 0,
        widthCss: sec.width,
        heightCss: sec.height,
        imagePath: resolve(imagePath),
        pxWidth: Math.round((sec.width || view.vw) * view.dsf),
        pxHeight: Math.round((sec.height || view.vh) * view.dsf),
      }
      media.push(std)
    }
    if (!media.length) throw new Error('Page capture produced no visible sections.')
    // Remove the temporary markers so nothing leaks if the context is reused (it is closed right after)
    const fullPagePath = join(outShotsDir, 'page-full.png')
    await page.evaluate(() => window.scrollTo(0, 0)).catch(() => {})
    await page.screenshot({ path: fullPagePath, fullPage: true, animations: 'disabled', timeout: 20000 }).catch(() => {})
    await context.close()
    return { meta, sections: media, viewport: { width: view.width, height: view.height, vw: view.vw, vh: view.vh, dsf: view.dsf }, fullPagePath: existsSync(fullPagePath) ? fullPagePath : '' }
  } finally {
    await browser.close()
  }
}

// ---------- orchestrator ----------

export async function prepareWebpage(spec = {}, outDir, { direction = {}, theme = null } = {}) {
  const shotsDir = join(outDir, 'page-shots')
  const pageDir = join(outDir, 'page')
  await mkdir(shotsDir, { recursive: true })
  await mkdir(pageDir, { recursive: true })

  const sourcePage = typeof spec.page === 'string' ? spec.page : ''
  const htmlInput = spec.html || (sourcePage && !/^https?:\/\//i.test(sourcePage) ? sourcePage : '')
  const urlInput = spec.pageUrl || spec.url || (sourcePage && /^https?:\/\//i.test(sourcePage) ? sourcePage : '')

  let server = null
  let sourceKind = 'generated'
  let htmlPath = ''
  let pageUrl = ''
  let idea = String(spec.idea || '').trim()

  try {
    if (htmlInput) {
      htmlPath = resolve(htmlInput)
      if (!existsSync(htmlPath)) throw new Error(`Webpage HTML not found: ${htmlPath}`)
      pageUrl = pathToFileURL(htmlPath).href
      sourceKind = 'html'
    } else if (urlInput) {
      pageUrl = urlInput
      sourceKind = 'url'
      if (spec.cmd) {
        console.log(`🌐 Starting dev server (${spec.cmd})…`)
        server = spawn(spec.cmd, { shell: true, cwd: spec.cwd || process.cwd(), stdio: 'ignore', detached: process.platform !== 'win32' })
        await waitForUrl(urlInput, { child: server }).catch((e) => { throw e })
      }
    } else {
      const repoDir = spec.cwd || process.cwd()
      const pkg = await readFile(join(repoDir, 'package.json'), 'utf8').then((s) => JSON.parse(s)).catch(() => null)
      const explicitIdea = Boolean(String(spec.idea || '').trim())
      if (!idea && pkg) idea = `${pkg.name || 'Project'}${pkg.description ? ` — ${pkg.description}` : ''}`
      if (!idea) idea = 'Your Product — made simple'
      const content = buildLandingContent({
        spec: { ...spec, idea },
        direction,
        repo: pkg ? { name: pkg.name, description: explicitIdea ? '' : pkg.description } : null,
      })
      const html = renderLandingHtml({ content, theme: theme || THEMES[0], direction, spec: { ...spec, idea } })
      htmlPath = join(pageDir, 'index.html')
      await writeFile(htmlPath, html)
      pageUrl = pathToFileURL(htmlPath).href
      sourceKind = 'generated'
      console.log(`🌐 Built webpage first: ${htmlPath}`)
    }

    const captured = await capturePageSections({
      url: sourceKind === 'generated' ? pageUrl : (sourceKind === 'url' ? pageUrl : ''),
      htmlPath: sourceKind === 'html' ? htmlPath : '',
      outShotsDir: shotsDir,
      format: spec.format || '16:9',
      quality: spec.quality || '720p',
    })

    const brandInfo = extractPageBrand(captured.meta, direction, theme)
    const pageTheme = sourceKind === 'generated' && theme
      ? { ...theme, id: 'page', name: 'Page palette' }
      : { ...brandInfo.theme, id: 'page' }
    const pageInfo = {
      source: sourceKind,
      generated: sourceKind === 'generated',
      htmlPath: htmlPath || undefined,
      pageDir: sourceKind === 'generated' ? pageDir : undefined,
      sourceUrl: sourceKind === 'url' ? pageUrl : undefined,
      title: captured.meta.title || brandInfo.title || idea || 'Webpage',
      description: captured.meta.description || brandInfo.description || '',
      brandName: idea && sourceKind === 'generated' ? parseIdeaName(idea).brand : brandInfo.brandName,
      theme: pageTheme,
      fontFamily: sourceKind === 'generated' ? (direction.bodyFont || brandInfo.bodyFont) : brandInfo.bodyFont,
      displayFont: sourceKind === 'generated' ? (direction.displayFont || brandInfo.displayFont) : brandInfo.displayFont,
      sections: captured.sections,
      viewport: captured.viewport,
      capturedAt: new Date().toISOString(),
    }
    if (!idea) idea = pageInfo.brandName || pageInfo.title || 'Webpage'
    await writeFile(join(outDir, 'page.json'), JSON.stringify({
      source: pageInfo.source,
      generated: pageInfo.generated,
      htmlPath: pageInfo.htmlPath,
      sourceUrl: pageInfo.sourceUrl,
      title: pageInfo.title,
      description: pageInfo.description,
      brandName: pageInfo.brandName,
      theme: pageInfo.theme,
      viewport: pageInfo.viewport,
      sections: pageInfo.sections.map((s) => ({
        index: s.index,
        kind: s.kindHint || '',
        heading: s.heading,
        widthCss: s.widthCss,
        heightCss: s.heightCss,
        pxWidth: s.pxWidth,
        pxHeight: s.pxHeight,
        image: `page-shots/${s.imagePath.split(/[\\/]/).pop()}`,
      })),
    }, null, 2))
    console.log(`   📸 Captured ${pageInfo.sections.length} page section(s) at ${captured.viewport.width}x${captured.viewport.height}`)
    return pageInfo
  } finally {
    if (server) killTree(server)
  }
}
