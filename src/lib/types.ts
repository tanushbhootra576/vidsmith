export type VideoFormat = '9:16' | '16:9' | '1:1'
export type SceneRole = 'Hook' | 'Setup' | 'Point' | 'Payoff' | 'CTA'
export type CaptionStyleId = 'bold' | 'clean' | 'neon' | 'minimal'
export type ProviderId = 'offline' | 'gemini' | 'groq' | 'openai'

export interface Scene {
  id: string
  role: SceneRole
  text: string
  visual: string
  themeId: string
  imageSeed?: string
}

export interface PlanSection {
  title: string
  detail: string
}

export interface ScoreCheck {
  label: string
  status: 'pass' | 'warn' | 'fail'
  tip: string
}

export interface ScriptScore {
  overall: number
  hook: number
  retention: number
  clarity: number
  cta: number
  checks: ScoreCheck[]
  estSeconds: number
  wordCount: number
}

export interface Theme {
  id: string
  name: string
  bg: string
  fg: string
  accent: string
  muted: string
}

export interface ProviderSettings {
  provider: ProviderId
  geminiKey: string
  groqKey: string
  openaiKey: string
  elevenLabsKey: string
  pexelsKey: string
}

export interface BriefInput {
  idea: string
  audience: string
  tone: string
  platform: string
  goal: string
  lengthSec: number
}
