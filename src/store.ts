import { create } from 'zustand'
import { generateScriptOffline } from './lib/viral'
import type { BriefInput, CaptionStyleId, PlanSection, ProviderSettings, Scene, VideoFormat } from './lib/types'

export type TabId = 'create' | 'preview' | 'agent' | 'settings'

interface StudioState {
  tab: TabId
  idea: string
  audience: string
  tone: string
  platform: string
  goal: string
  format: VideoFormat
  lengthSec: number
  plan: PlanSection[]
  hooks: string[]
  scenes: Scene[]
  selectedHook: number
  voiceId: string
  rate: number
  pitch: number
  captionStyle: CaptionStyleId
  captionScale: number
  emojis: boolean
  social: { caption: string; hashtags: string[] } | null
  changeLog: string[]
  settings: ProviderSettings
  set: (patch: Partial<StudioState>) => void
  setScene: (id: string, patch: Partial<Scene>) => void
  addScene: () => void
  removeScene: (id: string) => void
  moveScene: (id: string, dir: -1 | 1) => void
  saveSettings: (s: ProviderSettings) => void
}

function load<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as T) : fallback
  } catch {
    return fallback
  }
}

const defaultSettings: ProviderSettings = {
  provider: 'offline',
  geminiKey: '',
  groqKey: '',
  openaiKey: '',
  elevenLabsKey: '',
  pexelsKey: '',
}

const starterBrief: BriefInput = {
  idea: '5 morning habits that make you productive',
  audience: 'students and young professionals',
  tone: 'energetic and friendly',
  platform: 'YouTube Shorts',
  goal: 'Get more followers',
  lengthSec: 45,
}

const starterScenes = generateScriptOffline(starterBrief)

const saved = load<Partial<StudioState>>('vidsmith-project', {})

export const useStudio = create<StudioState>((set, get) => ({
  tab: 'create',
  idea: saved.idea ?? starterBrief.idea,
  audience: saved.audience ?? starterBrief.audience,
  tone: saved.tone ?? starterBrief.tone,
  platform: saved.platform ?? starterBrief.platform,
  goal: saved.goal ?? starterBrief.goal,
  format: saved.format ?? '9:16',
  lengthSec: saved.lengthSec ?? 45,
  plan: saved.plan ?? [],
  hooks: saved.hooks ?? [],
  scenes: saved.scenes?.length ? saved.scenes : starterScenes,
  selectedHook: saved.selectedHook ?? 0,
  voiceId: saved.voiceId ?? 'priya',
  rate: saved.rate ?? 1,
  pitch: saved.pitch ?? 0,
  captionStyle: saved.captionStyle ?? 'bold',
  captionScale: saved.captionScale ?? 1,
  emojis: saved.emojis ?? true,
  social: saved.social ?? null,
  changeLog: saved.changeLog ?? [],
  settings: load<ProviderSettings>('vidsmith-settings', defaultSettings),

  set: (patch) => {
    set(patch)
    const s = get()
    try {
      localStorage.setItem('vidsmith-project', JSON.stringify({
        idea: s.idea, audience: s.audience, tone: s.tone, platform: s.platform, goal: s.goal,
        format: s.format, lengthSec: s.lengthSec, plan: s.plan, hooks: s.hooks, scenes: s.scenes,
        selectedHook: s.selectedHook, voiceId: s.voiceId, rate: s.rate, pitch: s.pitch,
        captionStyle: s.captionStyle, captionScale: s.captionScale, emojis: s.emojis, social: s.social, changeLog: s.changeLog,
      }))
    } catch { /* storage unavailable */ }
  },

  setScene: (id, patch) => {
    const scenes = get().scenes.map((sc) => (sc.id === id ? { ...sc, ...patch } : sc))
    get().set({ scenes })
  },

  addScene: () => {
    const scene: Scene = {
      id: Math.random().toString(36).slice(2, 10),
      role: 'Point',
      text: 'New point. Write one clear spoken line here.',
      visual: 'b-roll related to this point',
      themeId: 'charcoal',
    }
    get().set({ scenes: [...get().scenes, scene] })
  },

  removeScene: (id) => {
    get().set({ scenes: get().scenes.filter((s) => s.id !== id) })
  },

  moveScene: (id, dir) => {
    const scenes = [...get().scenes]
    const i = scenes.findIndex((s) => s.id === id)
    const j = i + dir
    if (i < 0 || j < 0 || j >= scenes.length) return
    const [item] = scenes.splice(i, 1)
    scenes.splice(j, 0, item)
    get().set({ scenes })
  },

  saveSettings: (settings) => {
    set({ settings })
    try { localStorage.setItem('vidsmith-settings', JSON.stringify(settings)) } catch { /* noop */ }
  },
}))
