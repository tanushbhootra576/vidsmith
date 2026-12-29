import { useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertTriangle, Bot, Camera, Check, ChevronDown, ChevronUp, Clapperboard, Clock, Code, Download, Eye,
  FileText, Flame, Gauge, Globe, Image as ImageIcon, KeyRound, Lightbulb, Mic, Play, Plus, RefreshCw,
  Rocket, Settings as SettingsIcon, Sparkles, Square, Target, Terminal, Trash2, Video, Volume2, X,
} from 'lucide-react'
import Player from './components/Player'
import LandingPage from './LandingPage'
import { PLAYWRIGHT_CONFIG_HINT, planTask, toPlaywright, type AgentStep } from './lib/agent'
import { buildSrt, downloadText } from './lib/captions'
import { exportVideo } from './lib/exporter'
import { THEMES, themeById } from './lib/themes'
import type { CaptionStyleId, ProviderId, ProviderSettings, Scene, VideoFormat } from './lib/types'
import {
  buildHooks, estimateSeconds, fixScript, generatePlan, generateScriptOffline, generateScriptWithAI,
  scoreScript, socialCaption,
} from './lib/viral'
import { VOICE_PERSONAS, availableVoices, speak, stopSpeaking } from './lib/voices'
import { useStudio, type TabId } from './store'

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

const NAV: Array<{ id: TabId; label: string; icon: typeof Clapperboard }> = [
  { id: 'create', label: 'Create', icon: Clapperboard },
  { id: 'preview', label: 'Preview & export', icon: Play },
  { id: 'agent', label: 'Browser agent', icon: Bot },
  { id: 'settings', label: 'AI settings', icon: SettingsIcon },
]

const TAB_TITLES: Record<TabId, string> = {
  create: 'Create',
  preview: 'Preview & export',
  agent: 'Browser agent',
  settings: 'AI settings',
}

const CAPTION_STYLES: Array<{ id: CaptionStyleId; name: string; desc: string }> = [
  { id: 'bold', name: 'Bold Pop', desc: 'Solid accent blocks for hooks and high-retention scenes.' },
  { id: 'clean', name: 'Clean Bottom', desc: 'Bold white text with a soft shadow. Safe on any background.' },
  { id: 'neon', name: 'Neon Glow', desc: 'Glowing accent lettering for gaming, music, and night cuts.' },
  { id: 'minimal', name: 'Minimal Bar', desc: 'Small dark pill. Calm and premium when the visuals lead.' },
]

const PROVIDERS: Array<{ id: ProviderId; name: string; bestFor: string; keyHint: string }> = [
  { id: 'offline', name: 'Built-in Viral Engine', bestFor: 'Instant, free, and keyless. Template hooks, scene structure, scoring, and script fixing.', keyHint: 'No key needed' },
  { id: 'gemini', name: 'Google Gemini', bestFor: 'Generous free tier. Recommended for custom scripts on most projects.', keyHint: 'aistudio.google.com → API keys' },
  { id: 'groq', name: 'Groq', bestFor: 'Very fast responses with Llama models. Good for quick rewrites.', keyHint: 'console.groq.com → API keys' },
  { id: 'openai', name: 'OpenAI', bestFor: 'Strong writing quality, billed per use on your account.', keyHint: 'platform.openai.com → API keys' },
]

const ENGINE_THEME_MAP: Record<string, string> = {
  charcoal: 'charcoal',
  signal: 'editorial-light',
  paper: 'warm-paper',
  forest: 'forest-ink',
  ocean: 'slate-blue',
  blossom: 'warm-paper',
  midnight: 'clean-dark',
  sand: 'warm-paper',
}

const ENGINE_CAPTION_MAP: Record<CaptionStyleId, string> = {
  bold: 'bold',
  clean: 'clean',
  neon: 'neon',
  minimal: 'minimal',
}

function StageHead({ n, title, sub }: { n: string; title: string; sub: string }) {
  return (
    <div className="mb-5 flex items-start gap-3.5">
      <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-signal/40 bg-signal/10 font-mono text-[11px] font-bold text-signal">{n}</span>
      <div>
        <h2 className="font-display text-[21px] font-extrabold leading-tight tracking-tight text-white">{title}</h2>
        <p className="mt-0.5 text-[13px] leading-relaxed text-zinc-400">{sub}</p>
      </div>
    </div>
  )
}

function scoreTone(v: number) {
  return v >= 75 ? 'text-emerald-400' : v >= 50 ? 'text-amber-400' : 'text-rose-400'
}

function engineTheme(themeId: string): string {
  return ENGINE_THEME_MAP[themeId] ?? 'editorial-light'
}

function buildCliSpec(s: ReturnType<typeof useStudio.getState>) {
  const persona = VOICE_PERSONAS.find((p) => p.id === s.voiceId) ?? VOICE_PERSONAS[3]
  return {
    idea: s.idea,
    audience: s.audience,
    platform: s.platform,
    format: s.format,
    lengthSec: s.lengthSec,
    voice: persona.id,
    accent: persona.accent,
    gender: persona.gender,
    theme: engineTheme(s.scenes[0]?.themeId ?? 'charcoal'),
    background: 'solid',
    frame: 'clean',
    captionStyle: ENGINE_CAPTION_MAP[s.captionStyle],
    music: 'off',
    badge: false,
    emojis: s.emojis,
    photos: false,
    voiceover: 'auto',
    quality: '720p',
    fps: 30,
    scenes: s.scenes.map((sc) => ({
      id: sc.id,
      role: sc.role,
      text: sc.text,
      visual: sc.visual,
      themeId: engineTheme(sc.themeId),
    })),
  }
}

export default function App() {
  const s = useStudio()
  const [showStudio, setShowStudio] = useState(() => typeof window !== 'undefined' && window.location.search.includes('studio=1'))
  const [busy, setBusy] = useState('')
  const [exportPct, setExportPct] = useState(-1)
  const [exportError, setExportError] = useState('')
  const [copied, setCopied] = useState(false)
  const [exported, setExported] = useState('')

  const score = useMemo(() => scoreScript(s.scenes, s.rate), [s.scenes, s.rate])
  const persona = VOICE_PERSONAS.find((p) => p.id === s.voiceId) ?? VOICE_PERSONAS[3]

  useEffect(() => {
    const h = () => undefined
    window.speechSynthesis?.addEventListener?.('voiceschanged', h)
    availableVoices()
    return () => window.speechSynthesis?.removeEventListener?.('voiceschanged', h)
  }, [])

  const brief = () => ({
    idea: s.idea, audience: s.audience, tone: s.tone, platform: s.platform, goal: s.goal, lengthSec: s.lengthSec,
  })

  const makePlan = () => {
    const b = brief()
    s.set({ plan: generatePlan(b), hooks: buildHooks(b), selectedHook: 0 })
  }

  const makeScript = async () => {
    const b = brief()
    const hook = s.hooks[s.selectedHook] || generateScriptOffline(b)[0]?.text
    if (s.settings.provider === 'offline') {
      const scenes = generateScriptOffline(b, hook)
      s.set({
        scenes,
        changeLog: ['Script written by the built-in Viral Engine. Add a Gemini key in AI settings for fully custom scripts.'],
        social: socialCaption(b, hook || b.idea),
      })
      return
    }
    setBusy('Writing your script…')
    const result = await generateScriptWithAI(b, s.settings)
    if (result.scenes && result.scenes.length >= 3) {
      s.set({
        scenes: result.scenes,
        changeLog: [`Script written by ${PROVIDERS.find((p) => p.id === s.settings.provider)?.name ?? s.settings.provider}.`],
        social: socialCaption(b, result.scenes[0]?.text || hook || b.idea),
      })
    } else {
      const scenes = generateScriptOffline(b, hook)
      s.set({
        scenes,
        changeLog: [
          `AI provider did not return a usable script${result.error ? ` (${result.error})` : ''}. Used the built-in Viral Engine instead.`,
        ],
        social: socialCaption(b, hook || b.idea),
      })
    }
    setBusy('')
  }

  const applyFix = () => {
    const { scenes, changes } = fixScript(s.scenes, brief())
    s.set({ scenes, changeLog: changes })
  }

  const doExport = async () => {
    setExportError('')
    setExported('')
    setExportPct(0)
    try {
      const blob = await exportVideo({
        scenes: s.scenes,
        format: s.format,
        rate: s.rate,
        captionStyle: s.captionStyle,
        captionScale: s.captionScale,
        emojis: s.emojis,
        onProgress: setExportPct,
      })
      const ext = blob.type.includes('mp4') ? 'mp4' : 'webm'
      downloadBlob(blob, `vidsmith-video.${ext}`)
      setExported(`Silent .${ext} downloaded. Add voice with the CLI spec below or the script pack.`)
      setExportPct(-1)
    } catch (err) {
      setExportPct(-1)
      setExportError(err instanceof Error ? err.message : 'Export failed in this browser. Try Chrome or Edge.')
    }
  }

  const downloadScriptPack = () => {
    const txt = s.scenes.map((sc, i) => `SCENE ${i + 1} [${sc.role}] (${Math.round(estimateSeconds(sc.text, s.rate))}s)\n${sc.text}\nVisual: ${sc.visual}`).join('\n\n')
    downloadText(
      'vidsmith-script.txt',
      `VIDSMITH STUDIO - SCRIPT\n"${s.idea}"\nPlatform: ${s.platform} · Format: ${s.format} · Voice: ${persona.name} (${persona.label})\n\n${txt}\n\n--- POSTING CAPTION ---\n${s.social?.caption ?? ''}`,
    )
    downloadText('vidsmith-captions.srt', buildSrt(s.scenes, s.rate), 'text/plain')
    downloadText('vidsmith-spec.json', JSON.stringify(buildCliSpec(useStudio.getState()), null, 2), 'application/json')
  }

  const copySpecCommand = async () => {
    const cmd = 'npm run video -- run vidsmith-spec.json --out vidsmith-output/my-video'
    try {
      await navigator.clipboard.writeText(cmd)
      setCopied(true)
      setTimeout(() => setCopied(false), 1600)
    } catch { /* clipboard unavailable */ }
  }

  if (!showStudio) {
    return <LandingPage onOpenStudio={() => setShowStudio(true)} />
  }

  return (
    <div className="min-h-screen bg-ink font-sans text-zinc-100 lg:flex">
      {/* sidebar */}
      <aside className="border-b border-line/80 bg-[#0a0a0f] lg:sticky lg:top-0 lg:flex lg:h-screen lg:w-64 lg:shrink-0 lg:flex-col lg:border-b-0 lg:border-r">
        <div className="flex items-center justify-between gap-2 px-5 py-5">
          <button type="button" onClick={() => setShowStudio(false)} className="flex items-center gap-2.5 text-left" aria-label="Back to Vidsmith home">
            <span className="relative flex h-9 w-9 items-center justify-center rounded-[10px] bg-signal">
              <span className="absolute left-[6px] top-[7px] h-1 w-1 rounded-[1px] bg-ink/80" />
              <span className="absolute left-[6px] top-[15px] h-1 w-1 rounded-[1px] bg-ink/80" />
              <span className="absolute left-[6px] top-[23px] h-1 w-1 rounded-[1px] bg-ink/80" />
              <Play size={14} className="ml-1.5 fill-ink text-ink" strokeWidth={0} />
            </span>
            <span>
              <span className="block font-display text-[18px] font-extrabold leading-none tracking-[-0.04em] text-white">Vidsmith</span>
              <span className="mt-1 block font-mono text-[9.5px] uppercase tracking-[0.18em] text-zinc-500">Web Studio</span>
            </span>
          </button>
          <button
            type="button"
            onClick={() => setShowStudio(false)}
            className="rounded-full border border-line px-3 py-1.5 text-[11px] font-semibold text-zinc-400 transition hover:border-signal hover:text-white lg:hidden"
          >
            Home
          </button>
        </div>

        <nav className="flex gap-1 overflow-x-auto px-3 pb-3 lg:flex-col lg:overflow-visible lg:px-3 lg:pb-0" aria-label="Studio sections">
          {NAV.map((n, i) => {
            const Icon = n.icon
            const active = s.tab === n.id
            return (
              <button
                type="button"
                key={n.id}
                onClick={() => { s.set({ tab: n.id }); stopSpeaking() }}
                aria-current={active ? 'page' : undefined}
                className={`flex shrink-0 items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-sm font-semibold transition ${
                  active ? 'bg-signal text-white shadow-[0_10px_24px_-14px_rgba(255,90,42,0.9)]' : 'text-zinc-400 hover:bg-panel hover:text-white'
                }`}
              >
                <span className={`font-mono text-[10px] ${active ? 'text-white/70' : 'text-zinc-600'}`}>0{i + 1}</span>
                <Icon size={15} />
                {n.label}
              </button>
            )
          })}
        </nav>

        <div className="mt-auto hidden px-4 pb-5 pt-6 lg:block">
          <div className="rounded-2xl border border-line bg-panel p-4">
            <p className="flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-signal">
              <Flame size={13} /> Retention rule
            </p>
            <p className="mt-2 text-[12.5px] leading-relaxed text-zinc-400">
              Hook in 2 seconds, pay off the open loop late, end on one CTA. Aim for a score of 75 or higher before exporting.
            </p>
            <div className="mt-3 h-1 overflow-hidden rounded-full bg-panel2">
              <div className={`h-full rounded-full ${score.overall >= 75 ? 'bg-emerald-400' : score.overall >= 50 ? 'bg-amber-400' : 'bg-rose-400'}`} style={{ width: `${score.overall}%` }} />
            </div>
          </div>
        </div>
      </aside>

      <div className="min-w-0 flex-1">
        {/* top bar */}
        <div className="sticky top-0 z-30 border-b border-line/70 bg-ink/85 backdrop-blur-xl">
          <div className="flex items-center gap-3 px-4 py-3 sm:px-6">
            <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-zinc-500">Studio / {TAB_TITLES[s.tab]}</span>
            <span className="hidden min-w-0 flex-1 truncate pl-3 text-[13px] text-zinc-400 md:block">{s.idea}</span>
            <div className="ml-auto flex items-center gap-2">
              <span className="hidden rounded-full border border-line px-2.5 py-1 font-mono text-[10px] text-zinc-400 sm:inline-flex">{s.format}</span>
              <span className="hidden rounded-full border border-line px-2.5 py-1 font-mono text-[10px] text-zinc-400 sm:inline-flex">≈{score.estSeconds}s</span>
              <span className={`rounded-full border px-2.5 py-1 font-mono text-[10px] font-semibold ${score.overall >= 75 ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300' : score.overall >= 50 ? 'border-amber-500/40 bg-amber-500/10 text-amber-300' : 'border-rose-500/40 bg-rose-500/10 text-rose-300'}`}>
                score {score.overall}
              </span>
            </div>
          </div>
        </div>

        <main>
          {s.tab === 'create' && (
            <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-10">
              <header className="mb-8">
                <h1 className="display-title text-[clamp(2rem,4.4vw,3rem)] text-white">
                  Make a video people <span className="serif-accent text-signal">finish.</span>
                </h1>
                <p className="mt-3 max-w-2xl text-sm leading-relaxed text-zinc-400">
                  Brief, plan, script check, voice, visuals, captions, export. Everything stays in your browser until you choose to download it.
                </p>
              </header>

              <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_350px]">
                <div className="space-y-6">
                  {/* 01 brief */}
                  <section className="studio-card">
                    <StageHead n="01" title="Your brief" sub="Tell Vidsmith once. The plan, script, voice, and captions follow from here." />
                    <label className="field-label" htmlFor="idea">What is the video about?</label>
                    <textarea
                      id="idea"
                      value={s.idea}
                      onChange={(e) => s.set({ idea: e.target.value })}
                      rows={2}
                      className="input resize-y"
                      placeholder="e.g. 5 morning habits that make you productive"
                    />
                    <div className="mt-4 grid gap-4 sm:grid-cols-2">
                      <div>
                        <label className="field-label" htmlFor="aud">Who is it for?</label>
                        <input id="aud" value={s.audience} onChange={(e) => s.set({ audience: e.target.value })} className="input" placeholder="students, founders, creators…" />
                      </div>
                      <div>
                        <label className="field-label" htmlFor="goal">Goal</label>
                        <select id="goal" value={s.goal} onChange={(e) => s.set({ goal: e.target.value })} className="input">
                          {['Get more followers', 'Make people save the video', 'Get shares / sends', 'Drive comments', 'Sell something'].map((g) => <option key={g}>{g}</option>)}
                        </select>
                      </div>
                      <div>
                        <label className="field-label" htmlFor="plat">Platform</label>
                        <select id="plat" value={s.platform} onChange={(e) => s.set({ platform: e.target.value })} className="input">
                          {['YouTube Shorts', 'TikTok', 'Instagram Reels', 'LinkedIn', 'X (Twitter)'].map((g) => <option key={g}>{g}</option>)}
                        </select>
                      </div>
                      <div>
                        <label className="field-label" htmlFor="tone">Tone</label>
                        <select id="tone" value={s.tone} onChange={(e) => s.set({ tone: e.target.value })} className="input">
                          {['energetic and friendly', 'calm expert', 'funny and fast', 'dramatic storyteller', 'motivational coach'].map((g) => <option key={g}>{g}</option>)}
                        </select>
                      </div>
                    </div>

                    <p className="field-label mt-6">Format</p>
                    <div className="grid grid-cols-3 gap-2">
                      {([['9:16', 'Shorts · Reels · TikTok'], ['16:9', 'YouTube landscape'], ['1:1', 'Square feed post']] as Array<[VideoFormat, string]>).map(([f, d]) => (
                        <button
                          type="button"
                          key={f}
                          onClick={() => s.set({ format: f })}
                          aria-pressed={s.format === f}
                          className={`rounded-xl border px-3 py-3 text-left transition ${s.format === f ? 'border-signal bg-signal/10' : 'border-line bg-[#101016] hover:border-zinc-600'}`}
                        >
                          <span className="font-display text-base font-black text-white">{f}</span>
                          <span className="mt-0.5 block text-[11px] leading-snug text-zinc-500">{d}</span>
                        </button>
                      ))}
                    </div>

                    <p className="field-label mt-6">Target length</p>
                    <div className="flex flex-wrap gap-2">
                      {[30, 45, 60, 90].map((len) => (
                        <button
                          type="button"
                          key={len}
                          onClick={() => s.set({ lengthSec: len })}
                          aria-pressed={s.lengthSec === len}
                          className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-sm font-semibold transition ${s.lengthSec === len ? 'border-signal bg-signal text-white' : 'border-line bg-[#101016] text-zinc-300 hover:border-zinc-500'}`}
                        >
                          <Clock size={13} /> {len}s
                        </button>
                      ))}
                    </div>
                  </section>

                  {/* 02 plan */}
                  <section className="studio-card">
                    <StageHead n="02" title="Plan" sub="Structure before words: hooks, retention beats, and the posting pack." />
                    <button type="button" onClick={makePlan} className="btn btn-signal !rounded-xl">
                      <Target size={15} /> Build my plan
                    </button>
                    {s.plan.length > 0 && (
                      <div className="mt-5 grid gap-3 sm:grid-cols-2">
                        {s.plan.map((p, i) => (
                          <div key={i} className="animate-pop studio-soft p-4" style={{ animationDelay: `${i * 40}ms` }}>
                            <p className="text-sm font-bold text-white">{p.title}</p>
                            <p className="mt-1.5 text-[13px] leading-relaxed text-zinc-400">{p.detail}</p>
                          </div>
                        ))}
                      </div>
                    )}
                    {s.hooks.length > 0 && (
                      <div className="mt-6">
                        <p className="field-label">Pick your hook (first line)</p>
                        <div className="space-y-2">
                          {s.hooks.map((h, i) => (
                            <button
                              type="button"
                              key={i}
                              onClick={() => {
                                s.set({ selectedHook: i })
                                if (s.scenes[0]) s.setScene(s.scenes[0].id, { text: h })
                              }}
                              className={`flex w-full items-start gap-2.5 rounded-xl border px-3.5 py-2.5 text-left text-[13px] leading-relaxed transition ${s.selectedHook === i ? 'border-signal bg-signal/10 text-white' : 'border-line bg-[#101016] text-zinc-300 hover:border-zinc-600'}`}
                            >
                              <span className="mt-0.5 font-mono text-[11px] text-zinc-500">{String(i + 1).padStart(2, '0')}</span>
                              <span>{h}</span>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </section>

                  {/* 03 script */}
                  <section className="studio-card">
                    <StageHead n="03" title="Script" sub="One idea per scene. The checker scores hook, retention, clarity, and CTA." />
                    <div className="flex flex-wrap items-center gap-2">
                      <button type="button" onClick={makeScript} disabled={!!busy} className="btn btn-signal !rounded-xl">
                        <Sparkles size={15} /> {busy || 'Write my script'}
                      </button>
                      <button type="button" onClick={applyFix} className="btn btn-outline-light !rounded-xl">
                        <RefreshCw size={15} className="text-signal" /> Check &amp; fix
                      </button>
                      <button type="button" onClick={s.addScene} className="btn btn-outline-light !rounded-xl">
                        <Plus size={15} /> Add scene
                      </button>
                    </div>

                    <div className="studio-soft mt-5 p-4 sm:p-5">
                      <div className="flex flex-wrap items-center gap-5">
                        <div className="flex h-20 w-20 shrink-0 flex-col items-center justify-center rounded-2xl border border-line bg-panel">
                          <p className={`font-display text-[30px] font-extrabold leading-none ${scoreTone(score.overall)}`}>{score.overall}</p>
                          <p className="mt-1 font-mono text-[8.5px] uppercase tracking-[0.16em] text-zinc-500">Viral score</p>
                        </div>
                        <div className="grid min-w-0 flex-1 grid-cols-2 gap-x-5 gap-y-2 sm:grid-cols-4">
                          {([['Hook', score.hook], ['Retention', score.retention], ['Clarity', score.clarity], ['CTA', score.cta]] as Array<[string, number]>).map(([label, v]) => (
                            <div key={label}>
                              <div className="flex items-center justify-between text-[11px]">
                                <span className="text-zinc-400">{label}</span>
                                <span className={`font-mono font-bold ${scoreTone(v)}`}>{v}</span>
                              </div>
                              <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-panel2">
                                <div className={`h-full rounded-full ${v >= 75 ? 'bg-emerald-400' : v >= 50 ? 'bg-amber-400' : 'bg-rose-400'}`} style={{ width: `${v}%` }} />
                              </div>
                            </div>
                          ))}
                        </div>
                        <p className="w-full font-mono text-[11px] text-zinc-500 sm:w-auto">≈{score.estSeconds}s · {score.wordCount} words</p>
                      </div>
                      <ul className="mt-4 space-y-1.5 border-t border-line/70 pt-4">
                        {score.checks.map((c, i) => (
                          <li key={i} className="flex items-start gap-2 text-[13px] leading-relaxed text-zinc-300">
                            {c.status === 'pass' ? <Check size={15} className="mt-0.5 shrink-0 text-emerald-400" /> : c.status === 'warn' ? <AlertTriangle size={15} className="mt-0.5 shrink-0 text-amber-400" /> : <X size={15} className="mt-0.5 shrink-0 text-rose-400" />}
                            <span><b className="text-white">{c.label}:</b> {c.tip}</span>
                          </li>
                        ))}
                      </ul>
                      {s.changeLog.length > 0 && (
                        <div className="mt-4 rounded-xl border border-signal/20 bg-signal/[0.06] p-3.5">
                          <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-signal">Last change</p>
                          <ul className="mt-1.5 list-disc space-y-1 pl-4 text-[13px] leading-relaxed text-zinc-300">
                            {s.changeLog.map((c, i) => <li key={i}>{c}</li>)}
                          </ul>
                        </div>
                      )}
                    </div>

                    <div className="mt-5 space-y-3">
                      {s.scenes.map((sc, i) => {
                        const theme = themeById(sc.themeId)
                        return (
                          <div key={sc.id} className="rounded-2xl border border-line bg-[#101016] p-4" style={{ borderLeft: `3px solid ${theme.accent}` }}>
                            <div className="mb-2.5 flex flex-wrap items-center gap-2">
                              <span className="rounded-md px-2 py-1 font-mono text-[10px] font-bold" style={{ background: theme.accent, color: theme.bg === '#ff4d24' ? '#fff' : '#111116' }}>
                                {String(i + 1).padStart(2, '0')} · {sc.role}
                              </span>
                              <select
                                aria-label={`Scene ${i + 1} role`}
                                value={sc.role}
                                onChange={(e) => s.setScene(sc.id, { role: e.target.value as Scene['role'] })}
                                className="rounded-lg border border-line bg-panel px-2 py-1 text-xs font-semibold text-zinc-200 outline-none"
                              >
                                {['Hook', 'Setup', 'Point', 'Payoff', 'CTA'].map((r) => <option key={r}>{r}</option>)}
                              </select>
                              <span className="font-mono text-[11px] text-zinc-500">≈{Math.round(estimateSeconds(sc.text, s.rate))}s</span>
                              <span className="ml-auto flex gap-1">
                                <button type="button" aria-label="Move scene up" onClick={() => s.moveScene(sc.id, -1)} className="rounded-lg border border-line p-1.5 text-zinc-400 transition hover:border-zinc-500 hover:text-white"><ChevronUp size={14} /></button>
                                <button type="button" aria-label="Move scene down" onClick={() => s.moveScene(sc.id, 1)} className="rounded-lg border border-line p-1.5 text-zinc-400 transition hover:border-zinc-500 hover:text-white"><ChevronDown size={14} /></button>
                                <button type="button" aria-label="Speak this scene" onClick={() => speak(sc.text, persona, s.rate, s.pitch)} className="rounded-lg border border-line p-1.5 text-zinc-400 transition hover:border-signal hover:text-signal"><Volume2 size={14} /></button>
                                <button type="button" aria-label="Delete scene" onClick={() => s.removeScene(sc.id)} className="rounded-lg border border-line p-1.5 text-zinc-400 transition hover:border-rose-500 hover:text-rose-400"><Trash2 size={14} /></button>
                              </span>
                            </div>
                            <textarea
                              value={sc.text}
                              onChange={(e) => s.setScene(sc.id, { text: e.target.value })}
                              rows={2}
                              aria-label={`Scene ${i + 1} script`}
                              className="input resize-y leading-relaxed"
                            />
                            <div className="mt-2.5 flex flex-wrap items-center gap-2">
                              <span className="flex items-center gap-1 font-mono text-[10px] font-semibold uppercase tracking-wider text-zinc-500"><ImageIcon size={12} /> Visual</span>
                              <input
                                value={sc.visual}
                                onChange={(e) => s.setScene(sc.id, { visual: e.target.value })}
                                aria-label={`Scene ${i + 1} visual`}
                                className="input min-w-40 flex-1 !py-1.5 text-[13px]"
                                placeholder="b-roll description…"
                              />
                              <button
                                type="button"
                                onClick={() => s.setScene(sc.id, { imageSeed: sc.imageSeed ? undefined : `${Date.now().toString(36)}${i}` })}
                                aria-pressed={Boolean(sc.imageSeed)}
                                className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${sc.imageSeed ? 'border-signal bg-signal/10 text-signal' : 'border-line text-zinc-300 hover:border-zinc-500'}`}
                              >
                                {sc.imageSeed ? 'Pattern on' : 'Pattern'}
                              </button>
                              <span className="flex items-center gap-1.5" role="group" aria-label={`Scene ${i + 1} theme`}>
                                {THEMES.map((t) => (
                                  <button
                                    type="button"
                                    key={t.id}
                                    title={t.name}
                                    aria-label={`${t.name} theme`}
                                    aria-pressed={sc.themeId === t.id}
                                    onClick={() => s.setScene(sc.id, { themeId: t.id })}
                                    className={`h-5 w-5 rounded-full border-2 transition ${sc.themeId === t.id ? 'border-white' : 'border-transparent hover:border-zinc-500'}`}
                                    style={{ background: t.bg === '#16161c' ? '#3f3f4a' : t.bg }}
                                  />
                                ))}
                              </span>
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  </section>

                  {/* 04 voice */}
                  <section className="studio-card">
                    <StageHead n="04" title="Voice" sub="Pick a narrator. Press hear to preview the browser voice; the CLI maps the same persona to neural TTS." />
                    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                      {VOICE_PERSONAS.map((v) => {
                        const active = s.voiceId === v.id
                        return (
                          <div key={v.id} className={`rounded-2xl border p-4 transition ${active ? 'border-signal bg-signal/[0.08]' : 'border-line bg-[#101016]'}`}>
                            <div className="flex items-center justify-between gap-2">
                              <p className="font-display text-[17px] font-extrabold text-white">{v.name}</p>
                              <span className={`rounded-full px-2 py-0.5 font-mono text-[9.5px] font-semibold uppercase tracking-wider ${v.gender === 'Female' ? 'bg-rose-500/15 text-rose-300' : 'bg-sky-500/15 text-sky-300'}`}>{v.gender}</span>
                            </div>
                            <p className="text-[13px] font-semibold text-zinc-300">{v.label} · {v.accent.toUpperCase()}</p>
                            <p className="mt-1.5 min-h-10 text-xs leading-relaxed text-zinc-500">{v.desc}</p>
                            <p className="mt-1 font-mono text-[10px] text-zinc-600">Best for: {v.bestFor}</p>
                            <div className="mt-3 flex gap-2">
                              <button
                                type="button"
                                onClick={() => s.set({ voiceId: v.id, pitch: 0, rate: 1 })}
                                className={`flex-1 rounded-lg px-3 py-1.5 text-xs font-bold transition ${active ? 'bg-signal text-white' : 'border border-line text-zinc-200 hover:border-signal'}`}
                              >
                                {active ? 'Selected' : 'Use voice'}
                              </button>
                              <button
                                type="button"
                                aria-label={`Preview ${v.name}`}
                                onClick={() => speak(`${v.name} here. This is how I will narrate your video. Ready when you are.`, v, s.rate, s.pitch)}
                                className="inline-flex items-center gap-1 rounded-lg border border-line px-2.5 py-1.5 text-xs font-semibold text-zinc-200 transition hover:border-signal"
                              >
                                <Play size={12} /> Hear
                              </button>
                            </div>
                          </div>
                        )
                      })}
                    </div>
                    <div className="mt-4 grid gap-4 rounded-2xl border border-line bg-[#101016] p-4 sm:grid-cols-2">
                      <label className="field-label !mb-0">
                        Speed · {s.rate.toFixed(2)}×
                        <input type="range" min={0.7} max={1.4} step={0.02} value={s.rate} onChange={(e) => s.set({ rate: Number(e.target.value) })} className="mt-2 w-full" aria-label="Voice speed" />
                      </label>
                      <label className="field-label !mb-0">
                        Pitch shift · {s.pitch > 0 ? '+' : ''}{s.pitch.toFixed(2)}
                        <input type="range" min={-0.3} max={0.3} step={0.02} value={s.pitch} onChange={(e) => s.set({ pitch: Number(e.target.value) })} className="mt-2 w-full" aria-label="Voice pitch" />
                      </label>
                    </div>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <button type="button" onClick={() => speak(s.scenes.map((x) => x.text).join(' '), persona, s.rate, s.pitch)} className="btn btn-outline-light !rounded-xl">
                        <Mic size={15} className="text-signal" /> Listen to full narration
                      </button>
                      <button type="button" onClick={stopSpeaking} className="btn btn-outline-light !rounded-xl">Stop</button>
                    </div>
                  </section>

                  {/* 05 captions */}
                  <section className="studio-card">
                    <StageHead n="05" title="Captions &amp; post" sub="Burned-in captions for the export, plus an SRT, posting caption, and CLI spec." />
                    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                      {CAPTION_STYLES.map((c) => (
                        <button
                          type="button"
                          key={c.id}
                          onClick={() => s.set({ captionStyle: c.id })}
                          aria-pressed={s.captionStyle === c.id}
                          className={`rounded-2xl border p-3 text-left transition ${s.captionStyle === c.id ? 'border-signal bg-signal/[0.08]' : 'border-line bg-[#101016] hover:border-zinc-600'}`}
                        >
                          <span className="flex h-16 items-center justify-center rounded-xl bg-ink px-2">
                            <span
                              className={
                                c.id === 'bold'
                                  ? 'rounded-md bg-signal px-2 py-1 font-display text-[12px] font-black uppercase text-ink'
                                  : c.id === 'neon'
                                    ? 'font-display text-[12px] font-black uppercase text-signal'
                                    : c.id === 'minimal'
                                      ? 'rounded bg-black/60 px-2 py-1 text-[11px] font-medium text-white'
                                      : 'font-display text-[12px] font-extrabold uppercase text-white'
                              }
                              style={c.id === 'neon' ? { textShadow: '0 0 12px #ff5a2a' } : c.id === 'clean' ? { textShadow: '0 2px 10px rgba(0,0,0,.7)' } : undefined}
                            >
                              Captions pop
                            </span>
                          </span>
                          <span className="mt-2.5 block text-sm font-bold text-white">{c.name}</span>
                          <span className="mt-0.5 block text-xs leading-relaxed text-zinc-500">{c.desc}</span>
                        </button>
                      ))}
                    </div>
                    <div className="mt-4 flex flex-col gap-4 rounded-2xl border border-line bg-[#101016] p-4 sm:flex-row sm:items-center sm:justify-between">
                      <label className="field-label !mb-0 flex-1">
                        Caption size · {Math.round(s.captionScale * 100)}%
                        <input type="range" min={0.7} max={1.5} step={0.05} value={s.captionScale} onChange={(e) => s.set({ captionScale: Number(e.target.value) })} className="mt-2 w-full max-w-sm" aria-label="Caption size" />
                      </label>
                      <button
                        type="button"
                        onClick={() => s.set({ emojis: !s.emojis })}
                        aria-pressed={s.emojis}
                        className={`self-start rounded-full border px-4 py-2 text-xs font-bold transition sm:self-auto ${s.emojis ? 'border-signal bg-signal/10 text-signal' : 'border-line text-zinc-400 hover:border-zinc-500'}`}
                      >
                        Emoji cue {s.emojis ? 'on' : 'off'}
                      </button>
                    </div>

                    {s.social ? (
                      <div className="studio-soft mt-4 p-4">
                        <p className="flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-zinc-400"><Lightbulb size={13} className="text-amber-400" /> Ready-to-post caption</p>
                        <pre className="mt-2.5 whitespace-pre-wrap font-sans text-sm leading-relaxed text-zinc-200">{s.social.caption}</pre>
                        <button
                          type="button"
                          onClick={async () => { await navigator.clipboard.writeText(s.social?.caption ?? ''); setCopied(true); setTimeout(() => setCopied(false), 1600) }}
                          className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-line px-3 py-1.5 text-xs font-bold text-white transition hover:border-signal"
                        >
                          {copied ? <Check size={13} className="text-emerald-400" /> : <FileText size={13} />} {copied ? 'Copied' : 'Copy caption'}
                        </button>
                      </div>
                    ) : (
                      <p className="mt-4 text-[13px] text-zinc-500">Write a script to generate a ready-to-post caption and hashtags.</p>
                    )}
                  </section>
                </div>

                {/* sticky preview */}
                <div className="hidden xl:block">
                  <div className="sticky top-20 space-y-4">
                    <div className="studio-card !p-4">
                      <p className="mb-3 flex items-center gap-2 font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-zinc-400">
                        <Eye size={13} className="text-signal" /> Live preview · {s.format}
                      </p>
                      <Player compact />
                    </div>
                    <button type="button" onClick={() => s.set({ tab: 'preview' })} className="btn btn-signal w-full !rounded-xl">
                      <Rocket size={15} /> Preview &amp; export
                    </button>
                    <div className="studio-soft p-4">
                      <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-zinc-500">CLI-ready</p>
                      <p className="mt-1.5 text-[12.5px] leading-relaxed text-zinc-400">
                        The preview tab exports a spec JSON you can feed to the engine for a voiced MP4 with music and eval checks.
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {s.tab === 'preview' && (
            <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 sm:py-10">
              <h1 className="display-title text-[clamp(2rem,4.4vw,2.8rem)] text-white">Preview &amp; <span className="serif-accent text-signal">export</span></h1>
              <p className="mt-2.5 max-w-2xl text-sm leading-relaxed text-zinc-400">
                Watch with browser voiceover, scrub the timeline, then record the canvas. Browser export is a silent video with burned-in captions; use the CLI spec below for neural voice and an MP4 master.
              </p>

              <div className="mt-7 rounded-2xl border border-line bg-[#0c0c12] p-4 dot-grid sm:p-6">
                <Player />
              </div>

              <div className="mt-6 grid gap-4 rounded-2xl border border-line bg-panel p-5 sm:grid-cols-[1fr_auto] sm:items-center">
                <div>
                  <p className="font-display text-lg font-extrabold text-white">Record the video</p>
                  <p className="mt-1.5 text-sm leading-relaxed text-zinc-400">
                    {s.format} · {s.scenes.length} scenes · ≈{score.estSeconds}s · {persona.name} voice persona. Recording plays in real time, so keep this tab visible until it finishes.
                  </p>
                  {exportPct >= 0 && (
                    <div className="mt-3 h-2 max-w-md overflow-hidden rounded-full bg-panel2">
                      <div className="h-full rounded-full bg-signal transition-all" style={{ width: `${exportPct}%` }} />
                    </div>
                  )}
                  {exportPct >= 0 && <p className="mt-1.5 font-mono text-[11px] text-zinc-500">Rendering {exportPct}%</p>}
                  {exportError && <p className="mt-2 text-[13px] text-rose-300">{exportError}</p>}
                  {exported && <p className="mt-2 text-[13px] text-emerald-300">{exported}</p>}
                </div>
                <div className="flex flex-wrap gap-2">
                  <button type="button" onClick={doExport} disabled={exportPct >= 0} className="btn btn-signal !rounded-xl !px-5 !py-3">
                    <Download size={16} /> {exportPct >= 0 ? 'Rendering…' : 'Export video'}
                  </button>
                  <button type="button" onClick={downloadScriptPack} className="btn btn-outline-light !rounded-xl !px-5 !py-3">
                    <FileText size={16} className="text-signal" /> Script + SRT + spec
                  </button>
                </div>
              </div>

              <div className="mt-4 grid gap-4 rounded-2xl border border-line bg-panel p-5 lg:grid-cols-[1fr_1fr]">
                <div>
                  <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-signal">Voiced MP4 via CLI</p>
                  <p className="mt-2 text-[13px] leading-relaxed text-zinc-400">
                    Download the spec, then run it with the engine for neural voiceover, -14 LUFS mastering, H.264/AAC MP4, thumbnail, and eval.json.
                  </p>
                  <div className="mt-3 flex items-center justify-between gap-3 rounded-xl border border-line bg-[#0b0b10] px-3.5 py-3">
                    <code className="min-w-0 break-all font-mono text-[11.5px] text-zinc-300">npm run video -- run vidsmith-spec.json --out vidsmith-output/my-video</code>
                    <button type="button" onClick={copySpecCommand} aria-label="Copy CLI run command" className="shrink-0 rounded-lg border border-line p-1.5 text-zinc-400 transition hover:border-signal hover:text-white">
                      {copied ? <Check size={13} /> : <Code size={13} />}
                    </button>
                  </div>
                </div>
                <div className="grid gap-2 sm:grid-cols-3">
                  {[
                    ['Shoot 9:16 for Shorts', 'Switch format in Create step 01 before exporting.'],
                    ['Caption everything', 'Most social video is watched muted. Captions are burned in.'],
                    ['End on a loop', 'Let the last line flow into the first to earn rewatches.'],
                  ].map(([t, d]) => (
                    <div key={t} className="rounded-xl border border-line bg-[#101016] p-3.5">
                      <p className="flex items-center gap-1.5 text-[13px] font-bold text-white"><Gauge size={14} className="shrink-0 text-signal" />{t}</p>
                      <p className="mt-1 text-xs leading-relaxed text-zinc-500">{d}</p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {s.tab === 'agent' && <AgentTab />}
          {s.tab === 'settings' && <SettingsTab />}
        </main>
      </div>
    </div>
  )
}

// ------------------------------------------------------------------ agent

function AgentTab() {
  const [task, setTask] = useState('Search for "best morning routine" on YouTube, open the first result, take a screenshot')
  const [url, setUrl] = useState('https://www.youtube.com/results?search_query=best+morning+routine')
  const [steps, setSteps] = useState<AgentStep[]>([])
  const [log, setLog] = useState<string[]>([])
  const [running, setRunning] = useState(false)
  const [appliedUrl, setAppliedUrl] = useState('')
  const [recording, setRecording] = useState(false)
  const cancelRef = useRef(false)
  const recorderRef = useRef<MediaRecorder | null>(null)
  const chunksRef = useRef<BlobPart[]>([])
  const iframeRef = useRef<HTMLIFrameElement>(null)

  const pushLog = (line: string) => setLog((l) => [...l, `${new Date().toLocaleTimeString()}  ${line}`].slice(-60))

  const makePlan = () => {
    const planned = planTask(task, url)
    setSteps(planned)
    pushLog(`Planned ${planned.length} steps from your task.`)
  }

  const runPreview = async () => {
    if (running) return
    const planned = steps.length ? steps : planTask(task, url)
    setSteps(planned)
    setRunning(true)
    cancelRef.current = false
    setLog([])
    setAppliedUrl(url)
    pushLog(`Simulation mode: loading ${url} in the preview frame.`)
    pushLog('The preview only walks the checklist. It does not send clicks or keystrokes to the page.')
    await sleep(900)
    for (const step of planned) {
      if (cancelRef.current) { pushLog('Simulation stopped by you.'); break }
      if (step.kind === 'goto') continue
      pushLog(`Simulated step: ${step.note}`)
      await sleep(step.kind === 'wait' ? Math.min(1800, parseInt(step.value || '1200', 10)) : 900)
      if (step.kind === 'screenshot') pushLog('Screenshot step noted. Use the Screenshot button below for a real capture, or run the Playwright script.')
      if (step.kind === 'fill' && /youtube/i.test(url)) pushLog('Note: YouTube blocks embedded control. Open it in a new tab, or run the Playwright script for real automation.')
    }
    pushLog('Simulation finished. Download the Playwright spec to execute these steps for real.')
    setRunning(false)
  }

  const takeScreenshot = async () => {
    try {
      const doc = iframeRef.current?.contentWindow?.document
      if (doc && doc.body) {
        pushLog('This embed allows script access, but cross-origin canvas capture is still restricted. Use screen capture below for a real shot.')
      }
    } catch { /* cross-origin: expected */ }
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({ video: true })
      const track = stream.getVideoTracks()[0]
      const capture = new ImageCapture(track)
      const bmp = await capture.grabFrame()
      const c = document.createElement('canvas')
      c.width = bmp.width
      c.height = bmp.height
      const ctx = c.getContext('2d')
      if (ctx) {
        ctx.drawImage(bmp, 0, 0)
        c.toBlob((b) => { if (b) downloadBlob(b, 'vidsmith-agent-screenshot.png') }, 'image/png')
        pushLog('Screenshot saved as vidsmith-agent-screenshot.png.')
      }
      track.stop()
    } catch {
      pushLog('Screen capture was cancelled or unsupported here. Some browsers require HTTPS for getDisplayMedia.')
    }
  }

  const toggleRecord = async () => {
    if (recording) {
      recorderRef.current?.stop()
      return
    }
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false })
      chunksRef.current = []
      const rec = new MediaRecorder(stream, { mimeType: 'video/webm' })
      rec.ondataavailable = (e) => { if (e.data.size) chunksRef.current.push(e.data) }
      rec.onstop = () => {
        downloadBlob(new Blob(chunksRef.current, { type: 'video/webm' }), 'vidsmith-agent-recording.webm')
        stream.getTracks().forEach((t) => t.stop())
        setRecording(false)
        pushLog('Recording saved as vidsmith-agent-recording.webm.')
      }
      rec.start()
      recorderRef.current = rec
      setRecording(true)
      pushLog('Recording your screen. Press Stop recording when finished.')
    } catch {
      pushLog('Screen recording unavailable: permission denied or browser unsupported.')
    }
  }

  const code = useMemo(() => toPlaywright(steps.length ? steps : planTask(task, url), task), [steps, task, url])

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-10">
      <h1 className="display-title text-[clamp(2rem,4.4vw,2.8rem)] text-white">Browser <span className="serif-accent text-signal">agent</span></h1>
      <p className="mt-2.5 max-w-3xl text-sm leading-relaxed text-zinc-400">
        Describe a task in plain words. Vidsmith plans the steps, previews the site in a sandboxed frame, and writes a real Playwright test you can run locally for clicks, typing, screenshots, and session video.
      </p>
      <div className="mt-4 flex items-start gap-2.5 rounded-2xl border border-amber-500/25 bg-amber-500/[0.06] p-3.5 text-[13px] leading-relaxed text-amber-100/85">
        <AlertTriangle size={16} className="mt-0.5 shrink-0 text-amber-400" />
        <span><b>Simulation vs real automation:</b> the in-browser walkthrough is a checklist simulation because browsers block scripting inside cross-origin frames. The exported Playwright spec performs the real automation on your machine.</span>
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-[400px_minmax(0,1fr)]">
        <div className="space-y-4">
          <section className="studio-card">
            <label className="field-label" htmlFor="agent-task">Task for the agent</label>
            <textarea id="agent-task" value={task} onChange={(e) => setTask(e.target.value)} rows={3} className="input resize-y" placeholder='e.g. Search for "weight loss tips" on YouTube, click the first video, take a screenshot and record' />
            <label className="field-label mt-4" htmlFor="agent-url">Start URL</label>
            <input id="agent-url" value={url} onChange={(e) => setUrl(e.target.value)} className="input" placeholder="https://…" />
            <div className="mt-4 flex flex-wrap gap-2">
              <button type="button" onClick={makePlan} className="btn btn-outline-light !rounded-xl !py-2.5">
                <Bot size={15} className="text-signal" /> Plan steps
              </button>
              <button type="button" onClick={runPreview} disabled={running} className="btn btn-signal !rounded-xl !py-2.5">
                {running ? <Square size={14} /> : <Play size={14} />} {running ? 'Simulating…' : 'Simulate walkthrough'}
              </button>
              {running && (
                <button type="button" onClick={() => { cancelRef.current = true }} className="rounded-xl border border-rose-500/50 px-4 py-2.5 text-sm font-bold text-rose-300 transition hover:bg-rose-500/10">Stop</button>
              )}
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" onClick={takeScreenshot} className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-[#101016] px-3 py-2 text-xs font-bold text-zinc-200 transition hover:border-signal">
                <Camera size={14} /> Screenshot (share tab)
              </button>
              <button type="button" onClick={toggleRecord} className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-bold transition ${recording ? 'border-rose-500 bg-rose-500/15 text-rose-300' : 'border-line bg-[#101016] text-zinc-200 hover:border-signal'}`}>
                <Video size={14} className={recording ? 'animate-live' : ''} /> {recording ? 'Stop recording' : 'Record screen'}
              </button>
              <a href={url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-[#101016] px-3 py-2 text-xs font-bold text-zinc-200 transition hover:border-signal">
                <Globe size={14} /> Open site
              </a>
            </div>
          </section>

          <section className="studio-card">
            <p className="flex items-center gap-2 font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-zinc-300"><Terminal size={14} className="text-signal" /> Planned steps</p>
            {steps.length === 0 ? (
              <p className="mt-2.5 text-sm text-zinc-500">No plan yet. Describe the task and press Plan steps.</p>
            ) : (
              <ol className="mt-3 space-y-2">
                {steps.map((st, i) => (
                  <li key={st.id} className="flex items-start gap-2.5 rounded-xl border border-line bg-[#101016] px-3 py-2.5">
                    <span className="mt-0.5 rounded-md bg-panel2 px-1.5 py-0.5 font-mono text-[9.5px] font-bold uppercase text-zinc-300">{st.kind}</span>
                    <span className="text-[13px] leading-snug text-zinc-300"><b className="text-white">{i + 1}.</b> {st.note}</span>
                  </li>
                ))}
              </ol>
            )}
            {log.length > 0 && (
              <div className="mt-4 rounded-xl border border-line bg-[#07070b] p-3.5 font-mono text-[11px] leading-relaxed text-emerald-300/85">
                <p className="mb-1.5 text-[9.5px] uppercase tracking-[0.16em] text-zinc-500">Simulation log</p>
                {log.map((l, i) => <p key={i}>{l}</p>)}
                {running && <p className="animate-live">● simulating…</p>}
              </div>
            )}
          </section>
        </div>

        <div className="space-y-4">
          <section className="overflow-hidden rounded-2xl border border-line bg-panel">
            <div className="flex items-center gap-2 border-b border-line px-4 py-2.5">
              <span className="flex gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-rose-400" />
                <span className="h-2.5 w-2.5 rounded-full bg-amber-400" />
                <span className="h-2.5 w-2.5 rounded-full bg-emerald-400" />
              </span>
              <span className="ml-2 truncate font-mono text-xs text-zinc-400">{appliedUrl || url}</span>
              <span className="ml-auto hidden text-[11px] text-zinc-500 lg:block">Embeds may block preview</span>
            </div>
            {appliedUrl ? (
              <iframe ref={iframeRef} title="Agent preview browser" src={appliedUrl} className="h-[400px] w-full bg-white" sandbox="allow-scripts allow-same-origin allow-forms" />
            ) : (
              <div className="flex h-[400px] flex-col items-center justify-center gap-3 bg-[#0c0c12] p-8 text-center dot-grid">
                <Bot size={36} className="text-zinc-600" />
                <p className="max-w-sm text-sm leading-relaxed text-zinc-400">
                  Press <b className="text-white">Simulate walkthrough</b> to load the site here and step through the plan. Use the Playwright spec for real interaction.
                </p>
              </div>
            )}
          </section>

          <section className="studio-card">
            <p className="flex items-center gap-2 font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-zinc-300"><Code size={14} className="text-signal" /> Playwright spec · real automation</p>
            <p className="mt-2 text-[13px] leading-relaxed text-zinc-400">Save as <span className="font-mono text-zinc-200">agent.spec.ts</span> in a project with Playwright installed:</p>
            <pre className="mt-2.5 overflow-x-auto rounded-xl border border-line bg-[#07070b] p-3.5 font-mono text-[11px] leading-relaxed text-zinc-300">{`npm i -D @playwright/test
npx playwright install chromium
npx playwright test agent.spec.ts --headed`}</pre>
            <pre className="mt-3 max-h-72 overflow-auto rounded-xl border border-line bg-[#07070b] p-3.5 font-mono text-[11px] leading-relaxed text-emerald-200/85">{code}</pre>
            <pre className="mt-3 max-h-40 overflow-auto rounded-xl border border-line bg-[#0c0c12] p-3.5 font-mono text-[11px] leading-relaxed text-zinc-500">{PLAYWRIGHT_CONFIG_HINT}</pre>
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" onClick={() => downloadText('agent.spec.ts', code)} className="btn btn-signal !rounded-xl !py-2.5 !text-xs">
                <Download size={14} /> agent.spec.ts
              </button>
              <button type="button" onClick={() => downloadText('playwright.config.hint.ts', PLAYWRIGHT_CONFIG_HINT)} className="btn btn-outline-light !rounded-xl !py-2.5 !text-xs">
                <Download size={14} /> Config hint
              </button>
            </div>
          </section>
        </div>
      </div>
    </div>
  )
}

// ------------------------------------------------------------------ settings

function SettingsTab() {
  const s = useStudio()
  const [draft, setDraft] = useState<ProviderSettings>(s.settings)
  const [savedAt, setSavedAt] = useState(false)

  const save = () => {
    s.saveSettings(draft)
    setSavedAt(true)
    setTimeout(() => setSavedAt(false), 1800)
  }

  const field = (id: string, label: string, keyHint: string, value: string, onChange: (v: string) => void, placeholder: string) => (
    <div>
      <label className="field-label" htmlFor={id}>{label}</label>
      <input id={id} type="password" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} className="input font-mono" autoComplete="off" />
      <p className="mt-1.5 text-[11px] text-zinc-500">{keyHint} · stored only in this browser</p>
    </div>
  )

  return (
    <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6 sm:py-10">
      <h1 className="display-title flex items-center gap-3 text-[clamp(2rem,4.4vw,2.8rem)] text-white">
        <KeyRound size={26} className="text-signal" /> AI <span className="serif-accent text-signal">settings</span>
      </h1>
      <p className="mt-2.5 max-w-2xl text-sm leading-relaxed text-zinc-400">
        Everything works offline first. Keys only upgrade script quality and never touch Vidsmith servers: requests go straight from your browser to the provider you pick.
      </p>

      <section className="studio-card mt-7">
        <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-zinc-300">Script provider</p>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          {PROVIDERS.map((p) => (
            <button
              type="button"
              key={p.id}
              onClick={() => setDraft({ ...draft, provider: p.id })}
              aria-pressed={draft.provider === p.id}
              className={`rounded-2xl border p-4 text-left transition ${draft.provider === p.id ? 'border-signal bg-signal/[0.08]' : 'border-line bg-[#101016] hover:border-zinc-600'}`}
            >
              <span className="flex items-center justify-between gap-2">
                <span className="font-display text-[16px] font-extrabold text-white">{p.name}</span>
                {draft.provider === p.id && <Check size={16} className="text-signal" />}
              </span>
              <span className="mt-1 block text-[13px] leading-relaxed text-zinc-400">{p.bestFor}</span>
              <span className="mt-1.5 block font-mono text-[10.5px] text-zinc-600">{p.keyHint}</span>
            </button>
          ))}
        </div>
      </section>

      <section className="studio-card mt-4 grid gap-4 sm:grid-cols-2">
        {field('gemini-key', 'Gemini API key', 'aistudio.google.com → API keys', draft.geminiKey, (v) => setDraft({ ...draft, geminiKey: v }), 'AIza…')}
        {field('groq-key', 'Groq API key', 'console.groq.com → API keys', draft.groqKey, (v) => setDraft({ ...draft, groqKey: v }), 'gsk_…')}
        {field('openai-key', 'OpenAI API key', 'platform.openai.com → API keys', draft.openaiKey, (v) => setDraft({ ...draft, openaiKey: v }), 'sk-…')}
        {field('eleven-key', 'ElevenLabs API key (CLI voiceover)', 'elevenlabs.io → Profile → API key. Used by the CLI engine, not the browser preview.', draft.elevenLabsKey, (v) => setDraft({ ...draft, elevenLabsKey: v }), 'Your ElevenLabs key')}
      </section>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button type="button" onClick={save} className="btn btn-signal !rounded-xl">
          {savedAt ? <Check size={16} /> : <KeyRound size={16} />} {savedAt ? 'Saved' : 'Save settings'}
        </button>
        <p className="text-xs text-zinc-500">Keys stay in localStorage on this device.</p>
      </div>

      <section className="studio-card mt-6">
        <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-zinc-300">What runs where</p>
        <ul className="mt-3 space-y-2.5 text-sm leading-relaxed text-zinc-300">
          <li><b className="text-white">Scripts:</b> Built-in Viral Engine is keyless. Gemini, Groq, and OpenAI are optional cloud upgrades called directly from your browser.</li>
          <li><b className="text-white">Voice:</b> The browser preview uses your system speech voices. Neural voices (edge-tts, Piper, Kokoro, Windows SAPI, ElevenLabs) run in the CLI engine.</li>
          <li><b className="text-white">Video:</b> Browser export records the canvas in real time. The CLI renders deterministic frames and masters an H.264/AAC MP4 with FFmpeg.</li>
          <li><b className="text-white">Automation:</b> The exported Playwright spec records video and screenshots. Use it with a local Playwright install.</li>
        </ul>
      </section>

      <section className="studio-card mt-4">
        <p className="flex items-center gap-2 font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-zinc-300">
          <Bot size={15} className="text-signal" /> Use Vidsmith inside your coding agent
        </p>
        <p className="mt-2.5 text-sm leading-relaxed text-zinc-300">
          The same engine ships as an installable agent skill. From this repo, run the installer
          (<span className="font-mono text-zinc-100">skill/install.ps1</span> on Windows, <span className="font-mono text-zinc-100">skill/install.sh</span> on macOS/Linux),
          then tell OpenCode, Claude, or another agent: <i>&ldquo;Use vidsmith-video: make a portrait video about …, female voice, for Shorts.&rdquo;</i>
        </p>
        <p className="mt-2 text-sm leading-relaxed text-zinc-400">
          The skill asks a few clarifying questions, runs the CLI engine, and leaves
          <span className="font-mono text-zinc-200"> video.mp4 · video.webm · preview.png · thumbnail.png · script.txt · captions.srt · embed.html · POSTING.md · eval.json </span>
          in your project. Or drive it yourself: <span className="font-mono text-zinc-200">node engine/cli.js create</span>.
        </p>
      </section>
    </div>
  )
}
