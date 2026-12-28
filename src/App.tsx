import { useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertTriangle, Bot, Camera, Check, ChevronDown, ChevronUp, Clapperboard, Clock,
  Code, Download, Eye, FileText, Flame, Gauge, Globe, Image as ImageIcon, KeyRound,
  Lightbulb, Mic, Play, Plus, RefreshCw, Rocket, Settings as SettingsIcon, Sparkles,
  Square, Target, Terminal, Trash2, Video, Volume2, X,
} from 'lucide-react'
import Player from './components/Player'
import { PLAYWRIGHT_CONFIG_HINT, planTask, toPlaywright, type AgentStep } from './lib/agent'
import { buildSrt, downloadText } from './lib/captions'
import { exportVideo } from './lib/exporter'
import { THEMES, themeById } from './lib/themes'
import type { CaptionStyleId, ProviderId, ProviderSettings, VideoFormat } from './lib/types'
import {
  buildHooks, estimateSeconds, fixScript, generatePlan, generateScriptOffline,
  generateScriptWithAI, scoreScript, socialCaption,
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
  { id: 'create', label: 'Create video', icon: Clapperboard },
  { id: 'preview', label: 'Preview & export', icon: Play },
  { id: 'agent', label: 'Browser agent', icon: Bot },
  { id: 'settings', label: 'AI settings', icon: SettingsIcon },
]

const CAPTION_STYLES: Array<{ id: CaptionStyleId; name: string; desc: string }> = [
  { id: 'bold', name: 'Bold Pop', desc: 'Hormozi-style blocks. Best for hooks & retention.' },
  { id: 'clean', name: 'Clean Bottom', desc: 'Big white text, soft shadow. Safe everywhere.' },
  { id: 'neon', name: 'Neon Glow', desc: 'Glowing accent text. Gaming / music vibe.' },
  { id: 'minimal', name: 'Minimal Bar', desc: 'Small pill caption. Calm, premium feel.' },
]

const PROVIDERS: Array<{ id: ProviderId; name: string; bestFor: string; keyHint: string }> = [
  { id: 'offline', name: 'Built-in Viral Engine', bestFor: 'Works instantly, no keys, no cost. Template-based hooks + scoring.', keyHint: '—' },
  { id: 'gemini', name: 'Google Gemini', bestFor: 'Best free tier for scripts. Recommended for most creators.', keyHint: 'aistudio.google.com → API key' },
  { id: 'groq', name: 'Groq', bestFor: 'Fastest responses (Llama). Great for quick rewrites.', keyHint: 'console.groq.com → API keys' },
  { id: 'openai', name: 'OpenAI', bestFor: 'Strongest writing quality, paid per use.', keyHint: 'platform.openai.com → API keys' },
]

function StepHead({ n, title, sub }: { n: number; title: string; sub: string }) {
  return (
    <div className="mb-4 flex items-start gap-3">
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-signal font-display text-sm font-black text-white">{n}</span>
      <div>
        <h2 className="font-display text-lg font-extrabold leading-tight text-white">{title}</h2>
        <p className="text-sm text-zinc-400">{sub}</p>
      </div>
    </div>
  )
}

function scoreColor(v: number) {
  return v >= 75 ? 'text-emerald-400' : v >= 50 ? 'text-amber-400' : 'text-red-400'
}

export default function App() {
  const s = useStudio()
  const [busy, setBusy] = useState('')
  const [exportPct, setExportPct] = useState(-1)
  const [copied, setCopied] = useState(false)

  const score = useMemo(() => scoreScript(s.scenes, s.rate), [s.scenes, s.rate])
  const persona = VOICE_PERSONAS.find((p) => p.id === s.voiceId) ?? VOICE_PERSONAS[3]

  useEffect(() => {
    // warm up browser voices so pickBrowserVoice finds them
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
    setBusy('Writing your script…')
    const ai = await generateScriptWithAI(b, s.settings)
    if (ai && ai.length >= 3) {
      s.set({ scenes: ai, changeLog: [`Script written by ${s.settings.provider} AI.`] })
    } else {
      const scenes = generateScriptOffline(b, s.hooks[s.selectedHook])
      s.set({
        scenes,
        changeLog: s.settings.provider !== 'offline'
          ? ['AI provider did not respond — used the built-in Viral Engine instead. Check your key in AI settings.']
          : ['Script written by the built-in Viral Engine. Add a free Gemini key in AI settings for fully custom scripts.'],
      })
    }
    s.set({ social: socialCaption(b, b.idea) })
    setBusy('')
  }

  const applyFix = () => {
    const { scenes, changes } = fixScript(s.scenes, brief())
    s.set({ scenes, changeLog: changes })
  }

  const doExport = async () => {
    setExportPct(0)
    try {
      const blob = await exportVideo({
        scenes: s.scenes, format: s.format, rate: s.rate,
        onProgress: setExportPct,
      })
      downloadBlob(blob, `sastra-video.${blob.type.includes('mp4') ? 'mp4' : 'webm'}`)
      setExportPct(-1)
    } catch {
      setExportPct(-1)
      alert('Export was blocked by the browser. Try again in Chrome/Edge.')
    }
  }

  const downloadScriptPack = () => {
    const txt = s.scenes.map((sc, i) => `SCENE ${i + 1} [${sc.role}] (${Math.round(estimateSeconds(sc.text, s.rate))}s)\n${sc.text}\nVisual: ${sc.visual}`).join('\n\n')
    downloadText('sastra-script.txt', `SASTRA STUDIO — SCRIPT\n"${s.idea}"\nPlatform: ${s.platform} · Format: ${s.format} · Voice: ${persona.name} (${persona.label})\n\n${txt}\n\n--- POSTING CAPTION ---\n${s.social?.caption ?? ''}`)
    downloadText('sastra-captions.srt', buildSrt(s.scenes, s.rate), 'text/plain')
    downloadText('sastra-project.json', JSON.stringify({ brief: brief(), scenes: s.scenes, format: s.format, voice: persona.id, captionStyle: s.captionStyle }, null, 2), 'application/json')
  }

  return (
    <div className="min-h-screen bg-ink text-zinc-100 lg:flex">
      {/* sidebar */}
      <aside className="border-b border-line bg-panel lg:sticky lg:top-0 lg:flex lg:h-screen lg:w-60 lg:shrink-0 lg:flex-col lg:border-b-0 lg:border-r">
        <div className="flex items-center gap-2.5 px-5 py-4">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-signal text-white"><Clapperboard size={19} /></span>
          <div>
            <p className="font-display text-[17px] font-black leading-none tracking-tight text-white">SASTRA</p>
            <p className="text-[11px] font-medium text-zinc-500">Studio · one tool, whole video</p>
          </div>
        </div>
        <nav className="flex gap-1 overflow-x-auto px-3 pb-3 lg:flex-col lg:overflow-visible lg:px-3" aria-label="Studio sections">
          {NAV.map((n) => {
            const Icon = n.icon
            const active = s.tab === n.id
            return (
              <button
                key={n.id}
                onClick={() => { s.set({ tab: n.id }); stopSpeaking() }}
                className={`flex shrink-0 items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm font-semibold transition ${active ? 'bg-signal text-white' : 'text-zinc-400 hover:bg-panel2 hover:text-white'}`}
              >
                <Icon size={17} /> {n.label}
              </button>
            )
          })}
        </nav>
        <div className="mt-auto hidden px-5 pb-5 lg:block">
          <div className="rounded-xl border border-line bg-panel2 p-3.5">
            <p className="flex items-center gap-1.5 text-xs font-bold text-white"><Flame size={14} className="text-signal" /> Viral stack tip</p>
            <p className="mt-1.5 text-xs leading-relaxed text-zinc-400">Hook in 2s → loop payoff → one CTA. Score ≥ 75 before exporting.</p>
          </div>
        </div>
      </aside>

      <main className="min-w-0 flex-1">
        {s.tab === 'create' && (
          <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
            <header className="mb-6">
              <h1 className="font-display text-3xl font-black tracking-tight text-white sm:text-4xl">Make a video people finish.</h1>
              <p className="mt-1.5 max-w-2xl text-sm text-zinc-400">Brief → plan → script (auto-checked &amp; fixed) → voice → visuals → captions → export. Every tool you used to juggle, in one timeline.</p>
            </header>

            <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
              <div className="space-y-6">
                {/* 1 BRIEF */}
                <section className="rounded-2xl border border-line bg-panel p-5">
                  <StepHead n={1} title="Your brief" sub="Tell it once — plan, script, voice and captions all follow from here." />
                  <label className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-zinc-400" htmlFor="idea">What is the video about?</label>
                  <textarea id="idea" value={s.idea} onChange={(e) => s.set({ idea: e.target.value })} rows={2}
                    className="w-full rounded-xl border border-line bg-ink px-3.5 py-3 text-sm text-white outline-none focus:border-signal" placeholder="e.g. 5 morning habits that make you productive" />
                  <div className="mt-4 grid gap-4 sm:grid-cols-2">
                    <div>
                      <label className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-zinc-400" htmlFor="aud">Who is it for?</label>
                      <input id="aud" value={s.audience} onChange={(e) => s.set({ audience: e.target.value })} className="w-full rounded-xl border border-line bg-ink px-3.5 py-2.5 text-sm text-white outline-none focus:border-signal" placeholder="students, moms, founders…" />
                    </div>
                    <div>
                      <label className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-zinc-400" htmlFor="goal">Goal</label>
                      <select id="goal" value={s.goal} onChange={(e) => s.set({ goal: e.target.value })} className="w-full rounded-xl border border-line bg-ink px-3.5 py-2.5 text-sm text-white outline-none focus:border-signal">
                        {['Get more followers', 'Make people save the video', 'Get shares / sends', 'Drive comments', 'Sell something'].map((g) => <option key={g}>{g}</option>)}
                      </select>
                    </div>
                    <div>
                      <label className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-zinc-400" htmlFor="plat">Platform</label>
                      <select id="plat" value={s.platform} onChange={(e) => s.set({ platform: e.target.value })} className="w-full rounded-xl border border-line bg-ink px-3.5 py-2.5 text-sm text-white outline-none focus:border-signal">
                        {['YouTube Shorts', 'TikTok', 'Instagram Reels', 'LinkedIn', 'X (Twitter)'].map((g) => <option key={g}>{g}</option>)}
                      </select>
                    </div>
                    <div>
                      <label className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-zinc-400" htmlFor="tone">Tone</label>
                      <select id="tone" value={s.tone} onChange={(e) => s.set({ tone: e.target.value })} className="w-full rounded-xl border border-line bg-ink px-3.5 py-2.5 text-sm text-white outline-none focus:border-signal">
                        {['energetic and friendly', 'calm expert', 'funny and fast', 'dramatic storyteller', 'motivational coach'].map((g) => <option key={g}>{g}</option>)}
                      </select>
                    </div>
                  </div>

                  <p className="mb-1.5 mt-5 text-xs font-bold uppercase tracking-wide text-zinc-400">Format — you pick per project</p>
                  <div className="grid grid-cols-3 gap-2">
                    {([['9:16', 'Shorts / Reels / TikTok'], ['16:9', 'YouTube landscape'], ['1:1', 'Square feed post']] as Array<[VideoFormat, string]>).map(([f, d]) => (
                      <button key={f} onClick={() => s.set({ format: f })}
                        className={`rounded-xl border px-3 py-3 text-left transition ${s.format === f ? 'border-signal bg-signal/10' : 'border-line bg-ink hover:border-zinc-500'}`}>
                        <span className="font-display text-base font-black text-white">{f}</span>
                        <span className="block text-[11px] text-zinc-400">{d}</span>
                      </button>
                    ))}
                  </div>

                  <p className="mb-1.5 mt-5 text-xs font-bold uppercase tracking-wide text-zinc-400">Length</p>
                  <div className="flex flex-wrap gap-2">
                    {[30, 45, 60, 90].map((len) => (
                      <button key={len} onClick={() => s.set({ lengthSec: len })}
                        className={`flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-sm font-semibold transition ${s.lengthSec === len ? 'border-signal bg-signal text-white' : 'border-line bg-ink text-zinc-300 hover:border-zinc-500'}`}>
                        <Clock size={13} /> {len}s
                      </button>
                    ))}
                  </div>
                </section>

                {/* 2 PLAN */}
                <section className="rounded-2xl border border-line bg-panel p-5">
                  <StepHead n={2} title="Plan" sub="Structure before words — hooks, retention beats and the posting pack." />
                  <button onClick={makePlan} className="flex items-center gap-2 rounded-xl bg-signal px-4 py-2.5 text-sm font-bold text-white transition hover:bg-signal-dark">
                    <Target size={16} /> Build my plan
                  </button>
                  {s.plan.length > 0 && (
                    <div className="mt-4 grid gap-3 sm:grid-cols-2">
                      {s.plan.map((p, i) => (
                        <div key={i} className="animate-pop rounded-xl border border-line bg-ink p-3.5" style={{ animationDelay: `${i * 40}ms` }}>
                          <p className="text-sm font-bold text-white">{p.title}</p>
                          <p className="mt-1 text-[13px] leading-relaxed text-zinc-400">{p.detail}</p>
                        </div>
                      ))}
                    </div>
                  )}
                  {s.hooks.length > 0 && (
                    <div className="mt-5">
                      <p className="mb-2 text-xs font-bold uppercase tracking-wide text-zinc-400">Pick your hook (first line)</p>
                      <div className="space-y-2">
                        {s.hooks.map((h, i) => (
                          <button key={i}
                            onClick={() => {
                              s.set({ selectedHook: i })
                              if (s.scenes[0]) s.setScene(s.scenes[0].id, { text: h })
                            }}
                            className={`w-full rounded-xl border px-3.5 py-2.5 text-left text-sm transition ${s.selectedHook === i ? 'border-signal bg-signal/10 text-white' : 'border-line bg-ink text-zinc-300 hover:border-zinc-500'}`}>
                            <span className="mr-2 font-mono text-xs text-zinc-500">{i + 1}</span>{h}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </section>

                {/* 3 SCRIPT */}
                <section className="rounded-2xl border border-line bg-panel p-5">
                  <StepHead n={3} title="Script — checked & auto-fixed" sub="One idea per scene. The checker scores hook, retention, clarity and CTA." />
                  <div className="flex flex-wrap items-center gap-2">
                    <button onClick={makeScript} disabled={!!busy} className="flex items-center gap-2 rounded-xl bg-signal px-4 py-2.5 text-sm font-bold text-white transition hover:bg-signal-dark disabled:opacity-60">
                      <Sparkles size={16} /> {busy || 'Write my script'}
                    </button>
                    <button onClick={applyFix} className="flex items-center gap-2 rounded-xl border border-line bg-ink px-4 py-2.5 text-sm font-bold text-white transition hover:border-signal">
                      <RefreshCw size={16} className="text-signal" /> Check &amp; fix it
                    </button>
                    <button onClick={s.addScene} className="flex items-center gap-2 rounded-xl border border-line bg-ink px-4 py-2.5 text-sm font-bold text-zinc-200 transition hover:border-zinc-400">
                      <Plus size={16} /> Add scene
                    </button>
                  </div>

                  <div className="mt-4 rounded-xl border border-line bg-ink p-4">
                    <div className="flex flex-wrap items-center gap-4">
                      <div className="text-center">
                        <p className={`font-display text-4xl font-black ${scoreColor(score.overall)}`}>{score.overall}</p>
                        <p className="text-[11px] font-bold uppercase tracking-wide text-zinc-500">Viral score</p>
                      </div>
                      <div className="grid flex-1 grid-cols-2 gap-x-5 gap-y-1.5 text-xs sm:grid-cols-4">
                        {([['Hook', score.hook], ['Retention', score.retention], ['Clarity', score.clarity], ['CTA', score.cta]] as Array<[string, number]>).map(([label, v]) => (
                          <div key={label}>
                            <span className="text-zinc-400">{label}</span>{' '}
                            <span className={`font-bold ${scoreColor(v)}`}>{v}</span>
                            <div className="mt-1 h-1.5 rounded-full bg-panel2"><div className={`h-full rounded-full ${v >= 75 ? 'bg-emerald-400' : v >= 50 ? 'bg-amber-400' : 'bg-red-400'}`} style={{ width: `${v}%` }} /></div>
                          </div>
                        ))}
                      </div>
                      <p className="font-mono text-xs text-zinc-400">≈{score.estSeconds}s · {score.wordCount} words</p>
                    </div>
                    <ul className="mt-3 space-y-1.5">
                      {score.checks.map((c, i) => (
                        <li key={i} className="flex items-start gap-2 text-[13px] text-zinc-300">
                          {c.status === 'pass' ? <Check size={15} className="mt-0.5 shrink-0 text-emerald-400" /> : c.status === 'warn' ? <AlertTriangle size={15} className="mt-0.5 shrink-0 text-amber-400" /> : <X size={15} className="mt-0.5 shrink-0 text-red-400" />}
                          <span><b className="text-white">{c.label}:</b> {c.tip}</span>
                        </li>
                      ))}
                    </ul>
                    {s.changeLog.length > 0 && (
                      <div className="mt-3 rounded-lg bg-panel2 p-3">
                        <p className="text-xs font-bold text-white">Last check &amp; fix</p>
                        <ul className="mt-1 list-disc pl-5 text-[13px] text-zinc-300">
                          {s.changeLog.map((c, i) => <li key={i}>{c}</li>)}
                        </ul>
                      </div>
                    )}
                  </div>

                  <div className="mt-4 space-y-3">
                    {s.scenes.map((sc, i) => {
                      const theme = themeById(sc.themeId)
                      return (
                        <div key={sc.id} className="rounded-xl border border-line bg-ink p-3.5">
                          <div className="mb-2 flex flex-wrap items-center gap-2">
                            <span className="rounded-md px-2 py-0.5 font-mono text-[11px] font-bold text-white" style={{ background: theme.accent, color: theme.bg === '#ff4d24' ? '#fff' : '#111116' }}>
                              {i + 1} · {sc.role}
                            </span>
                            <select aria-label={`Scene ${i + 1} role`} value={sc.role} onChange={(e) => s.setScene(sc.id, { role: e.target.value as typeof sc.role })} className="rounded-md border border-line bg-panel px-2 py-1 text-xs font-semibold text-zinc-200 outline-none">
                              {['Hook', 'Setup', 'Point', 'Payoff', 'CTA'].map((r) => <option key={r}>{r}</option>)}
                            </select>
                            <span className="font-mono text-[11px] text-zinc-500">≈{Math.round(estimateSeconds(sc.text, s.rate))}s</span>
                            <span className="ml-auto flex gap-1">
                              <button aria-label="Move scene up" onClick={() => s.moveScene(sc.id, -1)} className="rounded-md border border-line p-1.5 text-zinc-400 hover:text-white"><ChevronUp size={14} /></button>
                              <button aria-label="Move scene down" onClick={() => s.moveScene(sc.id, 1)} className="rounded-md border border-line p-1.5 text-zinc-400 hover:text-white"><ChevronDown size={14} /></button>
                              <button aria-label="Speak this scene" onClick={() => speak(sc.text, persona, s.rate, s.pitch)} className="rounded-md border border-line p-1.5 text-zinc-400 hover:text-white"><Volume2 size={14} /></button>
                              <button aria-label="Delete scene" onClick={() => s.removeScene(sc.id)} className="rounded-md border border-line p-1.5 text-zinc-400 hover:text-red-400"><Trash2 size={14} /></button>
                            </span>
                          </div>
                          <textarea value={sc.text} onChange={(e) => s.setScene(sc.id, { text: e.target.value })} rows={2}
                            aria-label={`Scene ${i + 1} script`} className="w-full resize-y rounded-lg border border-line bg-panel px-3 py-2.5 text-sm leading-relaxed text-white outline-none focus:border-signal" />
                          <div className="mt-2 flex flex-wrap items-center gap-2">
                            <span className="flex items-center gap-1 text-[11px] font-bold uppercase tracking-wide text-zinc-500"><ImageIcon size={12} /> Visual</span>
                            <input value={sc.visual} onChange={(e) => s.setScene(sc.id, { visual: e.target.value })} aria-label={`Scene ${i + 1} visual`} className="min-w-40 flex-1 rounded-lg border border-line bg-panel px-2.5 py-1.5 text-[13px] text-zinc-200 outline-none focus:border-signal" placeholder="b-roll description…" />
                            <button
                              onClick={() => s.setScene(sc.id, { imageSeed: sc.imageSeed ? undefined : `${Date.now().toString(36)}${i}` })}
                              className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${sc.imageSeed ? 'border-signal text-signal' : 'border-line text-zinc-300 hover:border-zinc-400'}`}>
                              {sc.imageSeed ? 'Photo on' : 'Photo'}
                            </button>
                            <span className="flex items-center gap-1.5" role="group" aria-label={`Scene ${i + 1} theme`}>
                              {THEMES.map((t) => (
                                <button key={t.id} title={t.name} aria-label={`${t.name} theme`} onClick={() => s.setScene(sc.id, { themeId: t.id })}
                                  className={`h-5 w-5 rounded-full border-2 ${sc.themeId === t.id ? 'border-white' : 'border-transparent'}`} style={{ background: t.bg === '#16161c' ? '#3f3f4a' : t.bg }} />
                              ))}
                            </span>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                </section>

                {/* 4 VOICE */}
                <section className="rounded-2xl border border-line bg-panel p-5">
                  <StepHead n={4} title="Voice" sub="Pick a narrator — male & female creators voices. Press play to hear each one." />
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {VOICE_PERSONAS.map((v) => {
                      const active = s.voiceId === v.id
                      return (
                        <div key={v.id} className={`rounded-xl border p-3.5 transition ${active ? 'border-signal bg-signal/10' : 'border-line bg-ink'}`}>
                          <div className="flex items-center justify-between">
                            <p className="font-display font-extrabold text-white">{v.name}</p>
                            <span className={`rounded-full px-2 py-0.5 text-[10px] font-black uppercase ${v.gender === 'Female' ? 'bg-rose-500/20 text-rose-300' : 'bg-sky-500/20 text-sky-300'}`}>{v.gender}</span>
                          </div>
                          <p className="text-[13px] font-semibold text-zinc-300">{v.label}</p>
                          <p className="mt-1 min-h-10 text-xs leading-relaxed text-zinc-500">{v.desc}</p>
                          <p className="mt-1 text-[11px] text-zinc-500">Best for: {v.bestFor}</p>
                          <div className="mt-3 flex gap-2">
                            <button onClick={() => s.set({ voiceId: v.id, pitch: 0, rate: 1 })} className={`flex-1 rounded-lg px-3 py-1.5 text-xs font-bold transition ${active ? 'bg-signal text-white' : 'border border-line text-zinc-200 hover:border-zinc-400'}`}>
                              {active ? 'Selected' : 'Use voice'}
                            </button>
                            <button aria-label={`Preview ${v.name}`} onClick={() => speak(`${v.name} here. This is how I will narrate your video. Ready when you are.`, v, s.rate, s.pitch)}
                              className="flex items-center gap-1 rounded-lg border border-line px-2.5 py-1.5 text-xs font-semibold text-zinc-200 hover:border-signal">
                              <Play size={12} /> Hear
                            </button>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                  <div className="mt-4 grid gap-4 rounded-xl border border-line bg-ink p-4 sm:grid-cols-2">
                    <label className="text-xs font-bold uppercase tracking-wide text-zinc-400">
                      Speed · {s.rate.toFixed(2)}×
                      <input type="range" min={0.7} max={1.4} step={0.02} value={s.rate} onChange={(e) => s.set({ rate: Number(e.target.value) })} className="mt-2 w-full" aria-label="Voice speed" />
                    </label>
                    <label className="text-xs font-bold uppercase tracking-wide text-zinc-400">
                      Pitch shift · {s.pitch > 0 ? '+' : ''}{s.pitch.toFixed(2)}
                      <input type="range" min={-0.3} max={0.3} step={0.02} value={s.pitch} onChange={(e) => s.set({ pitch: Number(e.target.value) })} className="mt-2 w-full" aria-label="Voice pitch" />
                    </label>
                  </div>
                  <button onClick={() => speak(s.scenes.map((x) => x.text).join(' '), persona, s.rate, s.pitch)} className="mt-3 flex items-center gap-2 rounded-xl border border-line bg-ink px-4 py-2.5 text-sm font-bold text-white transition hover:border-signal">
                    <Mic size={16} className="text-signal" /> Listen to full narration
                  </button>
                  <button onClick={stopSpeaking} className="ml-2 rounded-xl border border-line bg-ink px-4 py-2.5 text-sm font-bold text-zinc-300 transition hover:border-zinc-400">Stop</button>
                </section>

                {/* 5 CAPTIONS */}
                <section className="rounded-2xl border border-line bg-panel p-5">
                  <StepHead n={5} title="Captions" sub="Word-by-word captions burned into the export, plus an .srt file for YouTube/TikTok." />
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    {CAPTION_STYLES.map((c) => (
                      <button key={c.id} onClick={() => s.set({ captionStyle: c.id })} className={`rounded-xl border p-3 text-left transition ${s.captionStyle === c.id ? 'border-signal bg-signal/10' : 'border-line bg-ink hover:border-zinc-500'}`}>
                        <span className="block rounded-lg bg-black/40 px-2 py-2 text-center font-display text-[13px] font-black uppercase text-white">
                          {c.id === 'neon' ? <span className="text-signal" style={{ textShadow: '0 0 10px #ff4d24' }}>Captions pop</span> : c.id === 'bold' ? <span className="rounded bg-signal px-1.5 py-0.5">Captions pop</span> : 'Captions pop'}
                        </span>
                        <span className="mt-2 block text-sm font-bold text-white">{c.name}</span>
                        <span className="block text-xs leading-relaxed text-zinc-500">{c.desc}</span>
                      </button>
                    ))}
                  </div>
                  <label className="mt-4 block text-xs font-bold uppercase tracking-wide text-zinc-400">
                    Caption size · {Math.round(s.captionScale * 100)}%
                    <input type="range" min={0.7} max={1.5} step={0.05} value={s.captionScale} onChange={(e) => s.set({ captionScale: Number(e.target.value) })} className="mt-2 w-full max-w-sm" aria-label="Caption size" />
                  </label>
                  {s.social && (
                    <div className="mt-4 rounded-xl border border-line bg-ink p-4">
                      <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-zinc-400"><Lightbulb size={14} className="text-amber-400" /> Ready-to-post caption</p>
                      <pre className="mt-2 whitespace-pre-wrap font-sans text-sm leading-relaxed text-zinc-200">{s.social.caption}</pre>
                      <button
                        onClick={async () => { await navigator.clipboard.writeText(s.social?.caption ?? ''); setCopied(true); setTimeout(() => setCopied(false), 1600) }}
                        className="mt-3 flex items-center gap-1.5 rounded-lg border border-line px-3 py-1.5 text-xs font-bold text-white hover:border-signal">
                        {copied ? <Check size={13} className="text-emerald-400" /> : <FileText size={13} />} {copied ? 'Copied' : 'Copy caption'}
                      </button>
                    </div>
                  )}
                </section>
              </div>

              {/* sticky preview */}
              <div className="hidden xl:block">
                <div className="sticky top-6">
                  <p className="mb-3 flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-zinc-400"><Eye size={14} className="text-signal" /> Live preview · {s.format}</p>
                  <Player compact />
                  <button onClick={() => s.set({ tab: 'preview' })} className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-signal px-4 py-3 text-sm font-bold text-white transition hover:bg-signal-dark">
                    <Rocket size={16} /> Preview &amp; export
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {s.tab === 'preview' && (
          <div className="mx-auto max-w-5xl px-4 py-6 sm:px-6">
            <h1 className="font-display text-3xl font-black tracking-tight text-white">Preview &amp; export</h1>
            <p className="mt-1.5 text-sm text-zinc-400">Watch with voiceover, scrub the timeline, then render. Exports include burned-in captions; the script pack adds .srt + posting caption.</p>
            <div className="mt-6"><Player /></div>

            <div className="mt-8 grid gap-4 rounded-2xl border border-line bg-panel p-5 sm:grid-cols-[1fr_auto] sm:items-center">
              <div>
                <p className="font-display text-lg font-extrabold text-white">Render the video</p>
                <p className="mt-1 text-sm text-zinc-400">
                  {s.format} · {s.scenes.length} scenes · ≈{score.estSeconds}s · voice {persona.name}. Rendering plays the video once — keep this tab visible.
                  Voice audio is mastered in preview; for a voiced file use the .srt + script pack with any TTS (ElevenLabs key slot is in AI settings).
                </p>
                {exportPct >= 0 && (
                  <div className="mt-3 h-2 max-w-md overflow-hidden rounded-full bg-panel2">
                    <div className="h-full bg-signal transition-all" style={{ width: `${exportPct}%` }} />
                  </div>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                <button onClick={doExport} disabled={exportPct >= 0} className="flex items-center gap-2 rounded-xl bg-signal px-5 py-3 text-sm font-bold text-white transition hover:bg-signal-dark disabled:opacity-60">
                  <Download size={17} /> {exportPct >= 0 ? `Rendering… ${exportPct}%` : 'Export video'}
                </button>
                <button onClick={downloadScriptPack} className="flex items-center gap-2 rounded-xl border border-line bg-ink px-5 py-3 text-sm font-bold text-white transition hover:border-signal">
                  <FileText size={17} className="text-signal" /> Script + SRT pack
                </button>
              </div>
            </div>

            <div className="mt-4 grid gap-3 sm:grid-cols-3">
              {[
                ['Shoot at 9:16 for Shorts/Reels', 'Your format is set per project — switch it in Create step 1 before exporting.'],
                ['Caption everything', '85% of social video is watched muted. Your captions are already burned in.'],
                ['End on a loop', 'Last line flows into the first when replayed — rewatches double watch-time.'],
              ].map(([t, d]) => (
                <div key={t} className="rounded-xl border border-line bg-panel p-4">
                  <p className="flex items-center gap-1.5 text-sm font-bold text-white"><Gauge size={15} className="text-signal" />{t}</p>
                  <p className="mt-1 text-[13px] leading-relaxed text-zinc-400">{d}</p>
                </div>
              ))}
            </div>
          </div>
        )}

        {s.tab === 'agent' && <AgentTab />}
        {s.tab === 'settings' && <SettingsTab />}
      </main>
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
    pushLog(`Opening ${url} in the preview browser…`)
    await sleep(1200)
    for (const step of planned) {
      if (cancelRef.current) { pushLog('Stopped by you.'); break }
      if (step.kind === 'goto') continue
      pushLog(`→ ${step.note}`)
      await sleep(step.kind === 'wait' ? Math.min(2200, parseInt(step.value || '1200', 10)) : 1100)
      if (step.kind === 'screenshot') pushLog('Screenshot step: use the Screenshot button below (sites often block in-page capture). For unattended capture use the Playwright script.')
      if (step.kind === 'fill' && /youtube/i.test(url)) pushLog('Note: YouTube blocks embedded control — open the site in a new tab to interact live, or run the Playwright script for full control.')
    }
    pushLog('Preview run finished. Generate the Playwright script for real, unattended automation.')
    setRunning(false)
  }

  const takeScreenshot = async () => {
    try {
      // same-origin attempt (works for allowed embeds)
      const doc = iframeRef.current?.contentWindow?.document
      if (doc && doc.body) {
        pushLog('Site allows embedding access — but canvas capture of cross-origin frames is limited. Use screen capture below for a guaranteed shot.')
      }
    } catch { /* cross-origin — expected */ }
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
        c.toBlob((b) => { if (b) downloadBlob(b, 'sastra-agent-screenshot.png') }, 'image/png')
        pushLog('Screenshot saved.')
      }
      track.stop()
    } catch {
      pushLog('Screen capture was cancelled or unsupported here. Tip: some browsers need HTTPS for getDisplayMedia.')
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
        downloadBlob(new Blob(chunksRef.current, { type: 'video/webm' }), 'sastra-agent-recording.webm')
        stream.getTracks().forEach((t) => t.stop())
        setRecording(false)
        pushLog('Recording saved as .webm.')
      }
      rec.start()
      recorderRef.current = rec
      setRecording(true)
      pushLog('Recording your tab/screen… click Stop when done.')
    } catch {
      pushLog('Screen recording unavailable (permission denied or browser unsupported).')
    }
  }

  const code = useMemo(() => toPlaywright(steps.length ? steps : planTask(task, url), task), [steps, task, url])

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
      <h1 className="font-display text-3xl font-black tracking-tight text-white">Browser agent</h1>
      <p className="mt-1.5 max-w-3xl text-sm text-zinc-400">
        Describe a task in plain words. The agent plans the steps, previews the site, and generates a <b className="text-zinc-200">Playwright script</b> you can run locally for full, unattended automation — clicks, typing, screenshots and session video.
      </p>

      <div className="mt-6 grid gap-6 xl:grid-cols-[420px_minmax(0,1fr)]">
        <div className="space-y-4">
          <section className="rounded-2xl border border-line bg-panel p-5">
            <label className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-zinc-400" htmlFor="agent-task">Task for the agent</label>
            <textarea id="agent-task" value={task} onChange={(e) => setTask(e.target.value)} rows={3}
              className="w-full rounded-xl border border-line bg-ink px-3.5 py-3 text-sm text-white outline-none focus:border-signal"
              placeholder='e.g. Search for "weight loss tips" on YouTube, click the first video, take a screenshot and record' />
            <label className="mb-1.5 mt-4 block text-xs font-bold uppercase tracking-wide text-zinc-400" htmlFor="agent-url">Start URL</label>
            <input id="agent-url" value={url} onChange={(e) => setUrl(e.target.value)}
              className="w-full rounded-xl border border-line bg-ink px-3.5 py-2.5 text-sm text-white outline-none focus:border-signal" placeholder="https://…" />
            <div className="mt-4 flex flex-wrap gap-2">
              <button onClick={makePlan} className="flex items-center gap-2 rounded-xl border border-line bg-ink px-4 py-2.5 text-sm font-bold text-white hover:border-signal">
                <Bot size={16} className="text-signal" /> Plan steps
              </button>
              <button onClick={runPreview} disabled={running} className="flex items-center gap-2 rounded-xl bg-signal px-4 py-2.5 text-sm font-bold text-white hover:bg-signal-dark disabled:opacity-60">
                {running ? <Square size={15} /> : <Play size={15} />} {running ? 'Running…' : 'Run preview'}
              </button>
              {running && (
                <button onClick={() => { cancelRef.current = true }} className="rounded-xl border border-red-500/50 px-4 py-2.5 text-sm font-bold text-red-300 hover:bg-red-500/10">Stop</button>
              )}
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              <button onClick={takeScreenshot} className="flex items-center gap-1.5 rounded-lg border border-line bg-ink px-3 py-2 text-xs font-bold text-zinc-200 hover:border-signal">
                <Camera size={14} /> Screenshot (share tab)
              </button>
              <button onClick={toggleRecord} className={`flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-bold transition ${recording ? 'border-red-500 bg-red-500/15 text-red-300' : 'border-line bg-ink text-zinc-200 hover:border-signal'}`}>
                <Video size={14} className={recording ? 'animate-live' : ''} /> {recording ? 'Stop recording' : 'Record screen'}
              </button>
              <a href={url} target="_blank" rel="noreferrer" className="flex items-center gap-1.5 rounded-lg border border-line bg-ink px-3 py-2 text-xs font-bold text-zinc-200 hover:border-signal">
                <Globe size={14} /> Open site ↗
              </a>
            </div>
          </section>

          <section className="rounded-2xl border border-line bg-panel p-5">
            <p className="flex items-center gap-2 text-sm font-bold text-white"><Terminal size={16} className="text-signal" /> Planned steps</p>
            {steps.length === 0 ? (
              <p className="mt-2 text-sm text-zinc-500">No plan yet — describe the task and press “Plan steps”.</p>
            ) : (
              <ol className="mt-3 space-y-2">
                {steps.map((st, i) => (
                  <li key={st.id} className="flex items-start gap-2.5 rounded-lg border border-line bg-ink px-3 py-2">
                    <span className="mt-0.5 rounded bg-panel2 px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase text-zinc-300">{st.kind}</span>
                    <span className="text-[13px] leading-snug text-zinc-300"><b className="text-white">{i + 1}.</b> {st.note}</span>
                  </li>
                ))}
              </ol>
            )}
            {log.length > 0 && (
              <div className="mt-4 rounded-lg bg-black/50 p-3 font-mono text-[11px] leading-relaxed text-emerald-300/90">
                {log.map((l, i) => <p key={i}>{l}</p>)}
                {running && <p className="animate-live">● agent working…</p>}
              </div>
            )}
          </section>
        </div>

        <div className="space-y-4">
          <section className="overflow-hidden rounded-2xl border border-line bg-panel">
            <div className="flex items-center gap-2 border-b border-line px-4 py-2.5">
              <span className="flex gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-red-400" /><span className="h-2.5 w-2.5 rounded-full bg-amber-400" /><span className="h-2.5 w-2.5 rounded-full bg-emerald-400" /></span>
              <span className="ml-2 truncate font-mono text-xs text-zinc-400">{appliedUrl || url}</span>
              <span className="ml-auto hidden text-[11px] text-zinc-500 sm:block">Some sites (YouTube, Google) block embedding — preview shows where allowed; Playwright handles the rest.</span>
            </div>
            {appliedUrl ? (
              <iframe ref={iframeRef} title="Agent preview browser" src={appliedUrl} className="h-[420px] w-full bg-white" sandbox="allow-scripts allow-same-origin allow-forms" />
            ) : (
              <div className="flex h-[420px] flex-col items-center justify-center gap-3 bg-ink p-8 text-center">
                <Bot size={36} className="text-zinc-600" />
                <p className="max-w-sm text-sm text-zinc-400">Press <b className="text-white">Run preview</b> to load the site here. The agent will walk through your planned steps.</p>
              </div>
            )}
          </section>

          <section className="rounded-2xl border border-line bg-panel p-5">
            <p className="flex items-center gap-2 text-sm font-bold text-white"><Code size={16} className="text-signal" /> Playwright script — full automation</p>
            <p className="mt-1 text-[13px] text-zinc-400">Save as <span className="font-mono text-zinc-200">agent.spec.ts</span> in a folder with Playwright installed:</p>
            <pre className="mt-2 overflow-x-auto rounded-lg bg-black/60 p-3 font-mono text-[11px] leading-relaxed text-zinc-300">{`npm i -D @playwright/test
npx playwright install chromium
npx playwright test agent.spec.ts --headed`}</pre>
            <pre className="mt-3 max-h-72 overflow-auto rounded-lg bg-black/60 p-3 font-mono text-[11px] leading-relaxed text-emerald-200/90">{code}</pre>
            <pre className="mt-3 max-h-40 overflow-auto rounded-lg bg-black/40 p-3 font-mono text-[11px] leading-relaxed text-zinc-400">{PLAYWRIGHT_CONFIG_HINT}</pre>
            <div className="mt-3 flex flex-wrap gap-2">
              <button onClick={() => downloadText('agent.spec.ts', code)} className="flex items-center gap-1.5 rounded-lg bg-signal px-3.5 py-2 text-xs font-bold text-white hover:bg-signal-dark">
                <Download size={14} /> agent.spec.ts
              </button>
              <button onClick={() => downloadText('playwright.config.hint.ts', PLAYWRIGHT_CONFIG_HINT)} className="flex items-center gap-1.5 rounded-lg border border-line bg-ink px-3.5 py-2 text-xs font-bold text-white hover:border-signal">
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

  const field = (label: string, keyHint: string, value: string, onChange: (v: string) => void, placeholder: string) => (
    <div>
      <label className="mb-1 block text-xs font-bold uppercase tracking-wide text-zinc-400">{label}</label>
      <input type="password" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder}
        className="w-full rounded-xl border border-line bg-ink px-3.5 py-2.5 font-mono text-sm text-white outline-none focus:border-signal" />
      <p className="mt-1 text-[11px] text-zinc-500">{keyHint} · stored only in your browser</p>
    </div>
  )

  return (
    <div className="mx-auto max-w-4xl px-4 py-6 sm:px-6">
      <h1 className="flex items-center gap-2.5 font-display text-3xl font-black tracking-tight text-white">
        <KeyRound size={26} className="text-signal" /> AI settings
      </h1>
      <p className="mt-1.5 max-w-2xl text-sm text-zinc-400">
        My pick for going viral: <b className="text-zinc-200">Gemini (free) for scripts</b>, built-in voices now, ElevenLabs later for human-grade voice. Everything works offline first — keys only upgrade quality.
      </p>

      <section className="mt-6 rounded-2xl border border-line bg-panel p-5">
        <p className="text-sm font-bold text-white">Script provider</p>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          {PROVIDERS.map((p) => (
            <button key={p.id} onClick={() => setDraft({ ...draft, provider: p.id })}
              className={`rounded-xl border p-4 text-left transition ${draft.provider === p.id ? 'border-signal bg-signal/10' : 'border-line bg-ink hover:border-zinc-500'}`}>
              <span className="flex items-center justify-between">
                <span className="font-display font-extrabold text-white">{p.name}</span>
                {draft.provider === p.id && <Check size={16} className="text-signal" />}
              </span>
              <span className="mt-1 block text-[13px] leading-relaxed text-zinc-400">{p.bestFor}</span>
              <span className="mt-1 block font-mono text-[11px] text-zinc-500">Get key: {p.keyHint}</span>
            </button>
          ))}
        </div>
      </section>

      <section className="mt-4 grid gap-4 rounded-2xl border border-line bg-panel p-5 sm:grid-cols-2">
        {field('Gemini API key', 'aistudio.google.com → “API keys”', draft.geminiKey, (v) => setDraft({ ...draft, geminiKey: v }), 'AIza…')}
        {field('Groq API key', 'console.groq.com → API Keys', draft.groqKey, (v) => setDraft({ ...draft, groqKey: v }), 'gsk_…')}
        {field('OpenAI API key', 'platform.openai.com → API keys', draft.openaiKey, (v) => setDraft({ ...draft, openaiKey: v }), 'sk-…')}
        {field('ElevenLabs API key (voice upgrade slot)', 'elevenlabs.io → Profile → API Key', draft.elevenLabsKey, (v) => setDraft({ ...draft, elevenLabsKey: v }), 'Your ElevenLabs key')}
        <div className="sm:col-span-2">
          {field('Pexels API key (stock footage slot)', 'pexels.com/api → free key', draft.pexelsKey, (v) => setDraft({ ...draft, pexelsKey: v }), 'Your Pexels key')}
        </div>
      </section>

      <div className="mt-4 flex items-center gap-3">
        <button onClick={save} className="flex items-center gap-2 rounded-xl bg-signal px-5 py-2.5 text-sm font-bold text-white hover:bg-signal-dark">
          {savedAt ? <Check size={16} /> : <KeyRound size={16} />} {savedAt ? 'Saved' : 'Save settings'}
        </button>
        <p className="text-xs text-zinc-500">Keys never leave your browser except to call that provider directly.</p>
      </div>

      <section className="mt-6 rounded-2xl border border-line bg-panel p-5">
        <p className="text-sm font-bold text-white">Recommended viral stack (what I chose for you)</p>
        <ul className="mt-2 list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-zinc-300">
          <li><b className="text-white">Scripts:</b> Gemini free tier → Groq for speed → OpenAI for polish. Built-in engine covers you with zero setup.</li>
          <li><b className="text-white">Voice:</b> browser voices for preview today; ElevenLabs when you want clone-grade narration.</li>
          <li><b className="text-white">Footage:</b> themed scenes + photos now; Pexels free API for real stock next.</li>
          <li><b className="text-white">Automation:</b> Playwright (free, records video + screenshots) for the browser agent.</li>
        </ul>
      </section>

      <section className="mt-4 rounded-2xl border border-line bg-panel p-5">
        <p className="flex items-center gap-2 text-sm font-bold text-white"><Bot size={16} className="text-signal" /> Use Sastra inside your coding agent (skill + engine)</p>
        <p className="mt-2 text-sm leading-relaxed text-zinc-300">
          The same engine ships as an installable agent skill. In your own project, run the installer from this repo
          (<span className="font-mono text-zinc-100">skill\install.ps1</span> on Windows, <span className="font-mono text-zinc-100">skill/install.sh</span> on macOS/Linux),
          then tell OpenCode / Claude / Antigravity: <i>“Use sastra-video: make a portrait video about …, female voice, for Shorts.”</i>
        </p>
        <p className="mt-2 text-sm leading-relaxed text-zinc-400">
          The skill asks clarifying questions (topic, orientation, platform, voice, tone, length, goal), runs the CLI engine, and drops
          <span className="font-mono text-zinc-200"> video.webm · preview.png · script.txt · captions.srt · embed.html · POSTING.md · voice/ clips </span>
          into your project. Or drive the engine directly: <span className="font-mono text-zinc-200">node engine/cli.js create</span>
        </p>
        <p className="mt-2 text-sm leading-relaxed text-emerald-300">
          Voiceover is on by default: Windows SAPI voices match the persona gender offline; use <span className="font-mono text-zinc-100">voiceover: "elevenlabs"</span>
          for cloud voices with a key, <span className="font-mono text-zinc-100">"off"</span> for silent captions-only video.
        </p>
      </section>
    </div>
  )
}
