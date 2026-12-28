import { THEMES } from './themes'
import type { BriefInput, PlanSection, ProviderSettings, Scene, ScriptScore, ScoreCheck } from './types'

export function uid(): string {
  return Math.random().toString(36).slice(2, 10)
}

/** ~150 wpm at rate 1.0 */
export function estimateSeconds(text: string, rate = 1): number {
  const words = text.trim().split(/\s+/).filter(Boolean).length
  return Math.max(1.2, (words / 150) * 60 / Math.max(0.5, rate))
}

function topicOf(idea: string): string {
  const t = idea.trim().replace(/\s+/g, ' ')
  return t.length > 90 ? t.slice(0, 90).trim() : t || 'this idea'
}

export function buildHooks(brief: BriefInput): string[] {
  const t = topicOf(brief.idea)
  const aud = brief.audience || 'you'
  return [
    `Stop scrolling. Nobody is talking about ${t} — and that's exactly why it works.`,
    `3 things about ${t} that ${aud} get wrong every single time. Number 2 will shock you.`,
    `I tried ${t} for 30 days. The result at day 7 changed everything.`,
    `POV: you finally understand ${t} — in the next 40 seconds.`,
    `Nobody tells ${aud} this about ${t}. Watch till the end.`,
    `This 10-second trick for ${t} beats everything you know.`,
  ]
}

export function generatePlan(brief: BriefInput): PlanSection[] {
  const t = topicOf(brief.idea)
  const aud = brief.audience || 'your audience'
  return [
    {
      title: 'The hook (first 2 seconds)',
      detail: `Open cold on the strongest claim about ${t}. No intro, no "hey guys". Promise a payoff at the end to hold ${aud} till the last second.`,
    },
    {
      title: 'Pattern interrupt at ~40%',
      detail: 'Change angle, zoom, or question halfway through. Retention on shorts drops hardest at the middle — plan a re-hook, not just filler.',
    },
    {
      title: 'One idea per scene',
      detail: 'Each scene = one spoken point, 6–12 seconds. Short sentences. If a line needs two breaths, split it into two scenes.',
    },
    {
      title: 'Open loop → payoff',
      detail: 'Tease the answer in scene 1 ("…and #3 is the part nobody expects"), pay it off in the second-last scene. Loops are what get rewatches.',
    },
    {
      title: 'CTA matched to the goal',
      detail: brief.goal.toLowerCase().includes('follow')
        ? 'End with a follow reason: "Follow for part 2 — tomorrow I test the extreme version."'
        : brief.goal.toLowerCase().includes('save')
          ? 'End with a save reason: "Save this — you will need it next week." Saves push distribution.'
          : brief.goal.toLowerCase().includes('share')
            ? 'End with a share trigger: "Send this to the one friend who needs it."'
            : 'End with one clear action only — comment, save, or follow. Never stack two CTAs.',
    },
    {
      title: `Posting pack for ${brief.platform}`,
      detail: `Caption with a question (comments = reach), 3–5 niche hashtags, pin your own comment with the follow-up promise. Post when ${aud} is most active, reply to first comments in 15 minutes.`,
    },
  ]
}

const THEME_ROTATION = ['charcoal', 'signal', 'forest', 'paper', 'ocean', 'midnight', 'sand', 'blossom']

function mkScene(role: Scene['role'], text: string, visual: string, idx: number): Scene {
  return {
    id: uid(),
    role,
    text,
    visual,
    themeId: THEME_ROTATION[idx % THEME_ROTATION.length],
  }
}

export function generateScriptOffline(brief: BriefInput, hook?: string): Scene[] {
  const t = topicOf(brief.idea)
  const aud = brief.audience || 'you'
  const hooks = buildHooks(brief)
  const h = hook && hook.trim() ? hook.trim() : hooks[0]
  const long = brief.lengthSec >= 75

  const scenes: Scene[] = [
    mkScene('Hook', h, `${t} — dramatic opener`, 0),
    mkScene('Setup', `Most people approach ${t} completely backwards. Here is what actually works, step by step.`, 'wrong way vs right way', 1),
    mkScene('Point', `First — start smaller than you think. One tiny win today beats a perfect plan that never starts.`, 'small first step', 2),
    mkScene('Point', `Second — copy what already works. Study the best ${t} content, steal the structure, add your own experience.`, 'study top creators', 3),
    mkScene('Point', `Third — and this is the part nobody expects — consistency beats talent here. Show up daily and the compound effect kicks in fast.`, 'consistency streak calendar', 4),
  ]
  if (long) {
    scenes.push(mkScene('Point', `Now the mistake that kills it for ${aud}: doing everything at once. Pick one lever, run it for a week, then measure.`, 'one lever at a time', 5))
  }
  scenes.push(
    mkScene('Payoff', `Do this and ${t} stops feeling hard. By day seven you will feel the shift — that is the real result.`, 'transformation result', 5),
    mkScene('CTA', ctaLine(brief), 'call to action subscribe follow', 6),
  )
  // Fit to the requested length: drop Point scenes first, then trim wording.
  const totalEst = () => scenes.reduce((n, sc) => n + estimateSeconds(sc.text), 0)
  while (totalEst() > brief.lengthSec * 1.2 && scenes.filter((x) => x.role === 'Point').length > 1) {
    scenes.splice(scenes.findIndex((x) => x.role === 'Point'), 1)
  }
  if (totalEst() > brief.lengthSec * 1.2) {
    const cap = brief.lengthSec <= 35 ? 14 : 20
    for (let i = 0; i < scenes.length; i++) {
      const words = scenes[i].text.split(/\s+/)
      if (words.length > cap) scenes[i] = { ...scenes[i], text: words.slice(0, cap).join(' ').replace(/[,\s—-]+$/, '') + '.' }
    }
  }
  return scenes
}

function ctaLine(brief: BriefInput): string {
  const g = brief.goal.toLowerCase()
  if (g.includes('save')) return 'Save this video — future you will thank you. And follow for part two tomorrow.'
  if (g.includes('share') || g.includes('send')) return 'Send this to one friend who needs it today. Follow for part two.'
  if (g.includes('comment')) return 'Comment your situation below — I reply to every single one. Follow for part two.'
  return 'Follow now — tomorrow I test the extreme version of this, and you do not want to miss it.'
}

// ---------------------------------------------------------------- scoring

function hasNumberOrQuestion(text: string): boolean {
  return /\d/.test(text) || text.includes('?') || /\b(stop|nobody|never|secret|truth|mistake|wrong)\b/i.test(text)
}

export function scoreScript(scenes: Scene[], rate = 1): ScriptScore {
  const checks: ScoreCheck[] = []
  const texts = scenes.map((s) => s.text.trim()).filter(Boolean)
  const totalWords = texts.reduce((n, t) => n + t.split(/\s+/).length, 0)
  const estSeconds = Math.round(texts.reduce((n, t) => n + estimateSeconds(t, rate), 0))

  // Hook
  const first = texts[0] ?? ''
  const firstWords = first.split(/\s+/).filter(Boolean).length
  let hook = 40
  if (firstWords >= 4 && firstWords <= 16) hook += 25
  else if (firstWords > 0) hook += 8
  if (hasNumberOrQuestion(first)) hook += 25
  if (/\byou\b/i.test(first)) hook += 10
  hook = Math.min(100, hook)
  checks.push({
    label: 'Hook strength',
    status: hook >= 75 ? 'pass' : hook >= 50 ? 'warn' : 'fail',
    tip: hook >= 75 ? 'Strong opener — curiosity + specificity in the first line.' : 'Rewrite the first line: add a number, a question, or a bold claim ("Stop scrolling…", "Nobody tells you…").',
  })

  // Retention
  const longScenes = texts.filter((t) => estimateSeconds(t, rate) > 14).length
  let retention = 90 - longScenes * 12
  if (scenes.some((s) => s.role === 'Payoff')) retention += 5
  if (estSeconds >= 25 && estSeconds <= 100) retention += 5
  retention = Math.max(5, Math.min(100, retention))
  checks.push({
    label: 'Retention shape',
    status: retention >= 75 ? 'pass' : retention >= 50 ? 'warn' : 'fail',
    tip: longScenes > 0 ? `${longScenes} scene(s) run long. Split them — one idea per scene keeps thumbs from swiping.` : 'Good pacing: short scenes, payoff present, open loop likely holds.',
  })

  // Clarity
  const sentences = texts.join(' ').split(/[.!?]+/).filter((s) => s.trim().length > 3)
  const avgLen = sentences.length ? totalWords / sentences.length : 99
  let clarity = avgLen <= 12 ? 95 : avgLen <= 17 ? 75 : avgLen <= 22 ? 55 : 35
  checks.push({
    label: 'Clarity & pace',
    status: clarity >= 75 ? 'pass' : clarity >= 50 ? 'warn' : 'fail',
    tip: clarity >= 75 ? 'Sentences are short and speakable. Good.' : `Average sentence is ${Math.round(avgLen)} words. Cut to under 15 words per sentence for voiceover.`,
  })

  // CTA
  const last = texts[texts.length - 1] ?? ''
  const hasCTA = /\b(follow|save|share|send|comment|subscribe|watch)\b/i.test(last)
  const cta = hasCTA ? 90 : 25
  checks.push({
    label: 'Call to action',
    status: hasCTA ? 'pass' : 'fail',
    tip: hasCTA ? 'Clear single CTA in the final scene.' : 'Final scene has no CTA. Add exactly one: follow for part 2, save this, or comment below.',
  })
  checks.push({
    label: `Length ≈ ${estSeconds}s · ${totalWords} words`,
    status: estSeconds >= 25 && estSeconds <= 100 ? 'pass' : 'warn',
    tip: estSeconds < 25 ? 'Very short — fine for a punch ad, but add a Point scene for more value.' : estSeconds > 100 ? 'Long for a short. Trim filler or split into a series (part 1 / part 2).' : 'Sweet spot for shorts retention.',
  })

  const overall = Math.round(hook * 0.35 + retention * 0.25 + clarity * 0.2 + cta * 0.2)
  return { overall, hook, retention, clarity, cta, checks, estSeconds, wordCount: totalWords }
}

// ---------------------------------------------------------------- fixing

const FILLERS: Array<[RegExp, string]> = [
  [/\bactually\b[,]?\s*/gi, ''],
  [/\bbasically\b[,]?\s*/gi, ''],
  [/\bliterally\b[,]?\s*/gi, ''],
  [/\bjust\b\s+/gi, ''],
  [/\bum+\b[,]?\s*/gi, ''],
  [/\buh+\b[,]?\s*/gi, ''],
  [/\bright\?\s*/gi, ''],
  [/\bso yeah\b[,]?\s*/gi, ''],
]

export function fixScript(scenes: Scene[], brief: BriefInput): { scenes: Scene[]; changes: string[] } {
  const changes: string[] = []
  let out = scenes.map((s) => ({ ...s }))

  // 1) strip fillers
  out = out.map((s) => {
    let t = s.text
    for (const [re, rep] of FILLERS) t = t.replace(re, rep)
    t = t.replace(/\s{2,}/g, ' ').replace(/\s+([.!?])/g, '$1').trim()
    if (t !== s.text.trim()) changes.push(`Scene ${out.indexOf(s) + 1}: removed filler words.`)
    return { ...s, text: t || s.text }
  })

  // 2) strengthen hook if weak
  const first = out[0]
  if (first) {
    const w = first.text.split(/\s+/).filter(Boolean).length
    if (!(hasNumberOrQuestion(first.text) && w <= 18)) {
      const better = buildHooks(brief)[0]
      first.text = better
      changes.push('Hook rewritten with a bold claim + curiosity gap.')
    }
  }

  // 3) shorten overlong scenes (>26 words → keep first coherent chunk)
  out = out.map((s, i) => {
    const words = s.text.split(/\s+/)
    if (words.length > 26) {
      const cut = words.slice(0, 24).join(' ').replace(/[.\s]+$/, '') + '.'
      changes.push(`Scene ${i + 1} shortened from ${words.length} to ${cut.split(/\s+/).length} words.`)
      return { ...s, text: cut }
    }
    return s
  })

  // 4) pattern interrupt in the middle point scene
  const mid = out.findIndex((s) => s.role === 'Point')
  if (mid >= 0 && !/but here'?s the twist/i.test(out[mid].text)) {
    out[mid] = { ...out[mid], text: `But here's the twist — ${out[mid].text.charAt(0).toLowerCase()}${out[mid].text.slice(1)}` }
    changes.push('Added a pattern interrupt ("But here\'s the twist") mid-video.')
  }

  // 5) ensure CTA
  const lastIdx = out.length - 1
  if (lastIdx >= 0 && !/\b(follow|save|share|send|comment|subscribe)\b/i.test(out[lastIdx].text)) {
    out[lastIdx] = { ...out[lastIdx], text: `${out[lastIdx].text.replace(/[.\s]+$/, '')}. ${ctaLine(brief)}` }
    changes.push('Final scene now ends with a clear CTA.')
  }

  if (changes.length === 0) changes.push('Script already clean — no fixes needed. Score it again after edits.')
  return { scenes: out, changes }
}

// ---------------------------------------------------------------- social pack

export function socialCaption(brief: BriefInput, hook: string): { caption: string; hashtags: string[] } {
  const all = `${brief.idea} ${brief.audience} ${brief.goal}`.toLowerCase()
  const pool: Array<[RegExp, string]> = [
    [/money|business|earn|startup/, '#moneytips'],
    [/fit|health|gym|yoga/, '#fitnessjourney'],
    [/food|recipe|cook/, '#foodie'],
    [/tech|code|ai|software/, '#techtok'],
    [/study|exam|student/, '#studywithme'],
    [/love|relationship/, '#relationshipadvice'],
    [/travel|trip/, '#travelgram'],
    [/morning|habit/, '#morningroutine'],
  ]
  const tags = ['#viral', '#learnontiktok', '#fyp']
  for (const [re, tag] of pool) if (re.test(all)) tags.push(tag)
  const caption = `${hook}\n\n${brief.goal.toLowerCase().includes('comment') ? '👇 Tell me your take in the comments — I read every one.' : '👇 Follow for part 2 tomorrow.'}\n\n${tags.slice(0, 6).join(' ')}`
  return { caption, hashtags: tags.slice(0, 6) }
}

// ---------------------------------------------------------------- AI providers

async function callOpenAiCompatible(
  url: string,
  key: string,
  model: string,
  prompt: string,
): Promise<string> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
    body: JSON.stringify({
      model,
      messages: [{ role: 'user', content: prompt }],
      temperature: 0.9,
      response_format: { type: 'json_object' },
    }),
  })
  if (!res.ok) throw new Error(`Provider error ${res.status}`)
  const data = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> }
  return data.choices?.[0]?.message?.content ?? ''
}

async function callGemini(key: string, prompt: string): Promise<string> {
  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(key)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: { temperature: 0.9, responseMimeType: 'application/json' },
      }),
    },
  )
  if (!res.ok) throw new Error(`Gemini error ${res.status}`)
  const data = (await res.json()) as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> }
  return data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('') ?? ''
}

function parseAiScenes(raw: string): Scene[] | null {
  try {
    const json = JSON.parse(raw) as { scenes?: Array<{ role?: string; text?: string; visual?: string }> }
    if (!Array.isArray(json.scenes) || json.scenes.length === 0) return null
    const roles: Scene['role'][] = ['Hook', 'Setup', 'Point', 'Point', 'Point', 'Payoff', 'CTA']
    return json.scenes.map((s, i) => ({
      id: uid(),
      role: (roles[i] ?? (s.role as Scene['role']) ?? 'Point') as Scene['role'],
      text: String(s.text ?? '').trim(),
      visual: String(s.visual ?? 'cinematic b-roll').trim(),
      themeId: THEMES[i % THEMES.length].id,
    })).filter((s) => s.text.length > 2)
  } catch {
    return null
  }
}

/** Try the configured AI provider; returns null to fall back to the offline engine. */
export async function generateScriptWithAI(brief: BriefInput, settings: ProviderSettings): Promise<Scene[] | null> {
  const prompt = `You are a viral short-form video strategist. Write a spoken-word script for a ${brief.lengthSec}-second vertical video.
Topic: "${brief.idea}". Audience: "${brief.audience}". Tone: "${brief.tone}". Platform: "${brief.platform}". Goal: "${brief.goal}".
Return ONLY JSON: {"scenes":[{"role":"Hook|Setup|Point|Payoff|CTA","text":"one speakable sentence or two, under 22 words","visual":"short b-roll description"}]}
Structure: Hook, Setup, 3 x Point, Payoff, CTA. Hook must use a number, question, or bold claim. No filler words.`

  try {
    if (settings.provider === 'gemini' && settings.geminiKey.trim()) {
      return parseAiScenes(await callGemini(settings.geminiKey.trim(), prompt))
    }
    if (settings.provider === 'groq' && settings.groqKey.trim()) {
      return parseAiScenes(await callOpenAiCompatible(
        'https://api.groq.com/openai/v1/chat/completions', settings.groqKey.trim(), 'llama-3.3-70b-versatile', prompt))
    }
    if (settings.provider === 'openai' && settings.openaiKey.trim()) {
      return parseAiScenes(await callOpenAiCompatible(
        'https://api.openai.com/v1/chat/completions', settings.openaiKey.trim(), 'gpt-4o-mini', prompt))
    }
  } catch {
    return null
  }
  return null
}
