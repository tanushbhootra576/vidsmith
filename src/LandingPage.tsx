import { useEffect, useState } from 'react'
import {
  Bot, Check, ChevronRight, Clapperboard, Clock, Code, Copy, Download, Eye, Film,
  Layers, Mic, Play, ShieldCheck, Sliders, Sparkles, Terminal, Video, Volume2,
} from 'lucide-react'

type PresetId = 'repo' | 'app' | 'formats' | 'review'
type ModeId = 'hackathon' | 'tutorial' | 'launch' | 'walkthrough'
type AccentFilter = 'all' | 'in' | 'us' | 'uk'

const PRESETS: Array<{ id: PresetId; label: string; blurb: string; command: string; outputs: string[] }> = [
  {
    id: 'repo',
    label: 'Repo to video',
    blurb: 'Shallow-clone a repository, detect its dev server, record the live app, and clean up the temp folder.',
    command: 'npm run video -- demo --repo https://github.com/tanushbhootra576/TheSuperRAG --mode hackathon',
    outputs: ['video.mp4', 'preview.png', 'captions.srt', 'eval.json', 'POSTING.md'],
  },
  {
    id: 'app',
    label: 'Local app demo',
    blurb: 'Boot your own server, drive the UI with Playwright steps, and cut a 16:9 tutorial with a chosen neural voice.',
    command: 'npm run video -- demo --url http://localhost:3456 --cmd "npm run dev -- -p 3456" --mode tutorial --accent in --gender male --format 16:9',
    outputs: ['video.mp4', 'video.webm', 'timings', 'project.json', 'eval.json'],
  },
  {
    id: 'formats',
    label: 'Script to all formats',
    blurb: 'Write a script from one idea and export 16:9, 9:16, and 1:1 in a single run, reusing cached voice clips.',
    command: 'npm run video -- create --yes --idea "5 terminal shortcuts that save hours" --accent in --gender female --quality 1080p --fps 60 --all-formats',
    outputs: ['16x9/video.mp4', '9x16/video.mp4', '1x1/video.mp4', 'index.html'],
  },
  {
    id: 'review',
    label: 'Review and refine',
    blurb: 'Open a local review studio to edit any scene script, re-render in the background, and inspect the eval report.',
    command: 'npm run video -- review vidsmith-output/tutorial',
    outputs: ['localhost review UI', 'background re-render', 'eval report'],
  },
]

const MODES: Record<ModeId, {
  label: string
  title: string
  layout: string
  pacing: string
  flow: string[]
  theme: { bg: string; fg: string; accent: string }
}> = {
  hackathon: {
    label: 'Hackathon',
    title: 'Hackathon and investor pitch',
    layout: 'Split screen: 54% live app, 34% kinetic copy',
    pacing: 'Fast hook, beat-locked cuts, repo CTA',
    flow: ['Hook', 'Live proof', 'Architecture', 'Impact stat', 'Repo CTA'],
    theme: { bg: '#16161c', fg: '#f4f4f5', accent: '#ff5a2a' },
  },
  tutorial: {
    label: 'Tutorial',
    title: 'YouTube tutorial and docs',
    layout: 'Full-bleed 16:9 capture with browser chrome',
    pacing: 'Clear step-by-step narration with cursor focus',
    flow: ['Topic intro', 'Type and submit', 'Wait for live response', 'Highlight result', 'Next steps'],
    theme: { bg: '#f4efe6', fg: '#1c1c22', accent: '#ff5a2a' },
  },
  launch: {
    label: 'Launch',
    title: 'Product launch and feature tour',
    layout: 'Split screen with staggered checklists',
    pacing: 'Energetic cadence synced to 120 BPM',
    flow: ['Problem', 'Feature checklist', 'Live demo', 'Performance metric', 'Install command'],
    theme: { bg: '#0d2f4a', fg: '#eaf5ff', accent: '#5cc8ff' },
  },
  walkthrough: {
    label: 'Walkthrough',
    title: 'Guided product walkthrough',
    layout: 'Browser chrome with custom display URL',
    pacing: 'Measured tour across key routes and states',
    flow: ['Overview', 'Primary workflow', 'CLI or API proof', 'Summary'],
    theme: { bg: '#123527', fg: '#eef7f0', accent: '#7fe0a8' },
  },
}

const VOICES: Array<{ id: string; name: string; accent: AccentFilter; accentLabel: string; gender: string; engine: string; wave: number[] }> = [
  { id: 'aarav', name: 'Aarav', accent: 'in', accentLabel: 'Indian', gender: 'Male', engine: 'en-IN-PrabhatNeural', wave: [30, 58, 42, 74, 52, 88, 46, 68, 34, 62, 28, 48] },
  { id: 'priya', name: 'Priya', accent: 'in', accentLabel: 'Indian', gender: 'Female', engine: 'en-IN-NeerjaExpressiveNeural', wave: [24, 46, 66, 40, 82, 58, 72, 38, 64, 44, 30, 52] },
  { id: 'vikram', name: 'Vikram', accent: 'in', accentLabel: 'Indian', gender: 'Male', engine: 'en-IN-PrabhatNeural', wave: [34, 62, 48, 70, 56, 80, 42, 60, 36, 54, 32, 50] },
  { id: 'meera', name: 'Meera', accent: 'in', accentLabel: 'Indian', gender: 'Female', engine: 'en-IN-NeerjaNeural', wave: [18, 34, 28, 48, 40, 58, 36, 50, 30, 42, 22, 38] },
  { id: 'ryan', name: 'Ryan', accent: 'us', accentLabel: 'US', gender: 'Male', engine: 'en-US-AndrewMultilingualNeural', wave: [28, 52, 44, 66, 50, 74, 46, 62, 38, 58, 30, 46] },
  { id: 'zara', name: 'Zara', accent: 'us', accentLabel: 'US', gender: 'Female', engine: 'en-US-AvaMultilingualNeural', wave: [32, 60, 48, 78, 54, 84, 44, 66, 36, 56, 30, 48] },
  { id: 'oliver', name: 'Oliver', accent: 'uk', accentLabel: 'UK', gender: 'Male', engine: 'en-GB-OliverNeural', wave: [26, 48, 40, 62, 46, 72, 42, 58, 32, 50, 28, 44] },
  { id: 'hollie', name: 'Hollie', accent: 'uk', accentLabel: 'UK', gender: 'Female', engine: 'en-GB-HollieNeural', wave: [22, 42, 36, 58, 48, 68, 40, 56, 34, 46, 26, 40] },
]

const PIPELINE = [
  {
    step: '01',
    module: 'brain.js',
    title: 'Plan and script',
    body: 'Mode-aware scene generation, beat-aligned durations, SRT and chapter structure, plus a script score for hook, retention, clarity, and CTA.',
  },
  {
    step: '02',
    module: 'voice.js · capture.js',
    title: 'Voice and capture',
    body: 'Neural TTS with per-segment caching and word-level VTT cues, paired with Playwright UI recording or live terminal output.',
  },
  {
    step: '03',
    module: 'render.js · edit.js',
    title: 'Composite and master',
    body: 'Deterministic frame-stepped rendering, burned-in captions, transitions and cards, then H.264/AAC encoding normalized to -14 LUFS.',
  },
  {
    step: '04',
    module: 'eval.js · review.js',
    title: 'Verify and refine',
    body: 'Stream, frame, duration, and loudness checks land in eval.json. The local review studio lets you edit any scene and re-render on demand.',
  },
]

const FEATURES = [
  { icon: Film, title: 'Frame-stepped renderer', body: 'Every frame is composed deterministically at exact integer timing. No dropped frames, no realtime screen-capture jitter.' },
  { icon: Volume2, title: 'Real audio mastering', body: 'Voice and a synthesized or custom music bed are mixed and normalized to -14 LUFS before H.264/AAC export.' },
  { icon: Mic, title: 'Cached neural voices', body: 'edge-tts, Piper, Kokoro, Windows SAPI, and ElevenLabs behind one interface. Per-segment SHA-256 cache makes re-renders fast.' },
  { icon: Eye, title: 'Live app capture', body: 'Playwright walks your UI through scripted steps while syncing every scene to real captures, clicks, and cursor focus.' },
  { icon: Layers, title: 'One spec, every ratio', body: 'Export 16:9, 9:16, and 1:1 in one pass with a contact-sheet index linking all three cuts.' },
  { icon: ShieldCheck, title: 'Eval gate included', body: 'Checks streams, dimensions, duration, loudness, silence, captured frames, and script slop, then writes an eval.json verdict.' },
  { icon: Sliders, title: 'Built-in review studio', body: 'A local click-to-edit timeline with Range-safe video serving and a background re-render API.' },
  { icon: Terminal, title: 'Repo to video', body: 'Point demo at a repository. Vidsmith detects the package manager, framework, dev script, and port, then records it live.' },
]

const SKILL_PROMPT = `Use vidsmith-video: make a 45 second portrait launch video about
"5 terminal shortcuts that save hours", Indian female voice,
editorial light theme, for YouTube Shorts.`

function Wordmark({ dark = false }: { dark?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2.5">
      <span className="relative flex h-9 w-9 items-center justify-center rounded-[11px] bg-signal">
        <span className="absolute left-[6px] top-[7px] h-[4px] w-[4px] rounded-[1px] bg-ink/85" />
        <span className="absolute left-[6px] top-[15.5px] h-[4px] w-[4px] rounded-[1px] bg-ink/85" />
        <span className="absolute left-[6px] top-[24px] h-[4px] w-[4px] rounded-[1px] bg-ink/85" />
        <Play size={15} className="ml-1.5 fill-ink text-ink" strokeWidth={0} />
      </span>
      <span className={`font-display text-[22px] font-extrabold leading-none tracking-[-0.04em] ${dark ? 'text-cream' : 'text-ink'}`}>
        Vidsmith
      </span>
    </span>
  )
}

function CopyButton({ value, k, copiedKey, onCopy, dark = false }: { value: string; k: string; copiedKey: string; onCopy: (k: string, v: string) => void; dark?: boolean }) {
  const copied = copiedKey === k
  return (
    <button
      type="button"
      onClick={() => onCopy(k, value)}
      aria-label={copied ? 'Copied' : 'Copy to clipboard'}
      className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-2.5 py-1.5 font-mono text-[11px] font-semibold transition ${
        dark
          ? 'border-white/15 text-cream/80 hover:border-signal hover:text-white'
          : 'border-ink/15 text-ink/70 hover:border-ink hover:text-ink'
      }`}
    >
      {copied ? <Check size={13} /> : <Copy size={13} />}
      {copied ? 'Copied' : 'Copy'}
    </button>
  )
}

export default function LandingPage({ onOpenStudio }: { onOpenStudio: () => void }) {
  const [presetId, setPresetId] = useState<PresetId>('repo')
  const [copiedKey, setCopiedKey] = useState('')
  const [activeMode, setActiveMode] = useState<ModeId>('hackathon')
  const [accentFilter, setAccentFilter] = useState<AccentFilter>('all')
  const [skillOs, setSkillOs] = useState<'unix' | 'win'>('unix')
  const [heroCaptionIdx, setHeroCaptionIdx] = useState(0)

  useEffect(() => {
    const id = window.setInterval(() => setHeroCaptionIdx((i) => (i + 1) % 3), 2200)
    return () => window.clearInterval(id)
  }, [])

  const preset = PRESETS.find((p) => p.id === presetId) ?? PRESETS[0]
  const mode = MODES[activeMode]
  const voices = accentFilter === 'all' ? VOICES : VOICES.filter((v) => v.accent === accentFilter)
  const skillCommand = skillOs === 'unix'
    ? './skill/install.sh'
    : 'powershell -ExecutionPolicy Bypass -File .\\skill\\install.ps1'
  const heroCaptions = ['STOP SCROLLING.', 'NOBODY TALKS ABOUT THIS.', 'WATCH TILL THE END.']

  const copy = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value)
      setCopiedKey(key)
      window.setTimeout(() => setCopiedKey((c) => (c === key ? '' : c)), 1800)
    } catch {
      setCopiedKey('')
    }
  }

  return (
    <div className="min-h-screen overflow-x-hidden bg-paper text-ink antialiased">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-full focus:bg-ink focus:px-4 focus:py-2 focus:text-sm focus:text-cream">
        Skip to content
      </a>

      {/* ---------------- header ---------------- */}
      <header className="sticky top-0 z-40 border-b border-ink/10 bg-paper/85 backdrop-blur-xl">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-5 py-3.5 sm:px-8">
          <a href="#top" className="shrink-0" aria-label="Vidsmith home">
            <Wordmark />
          </a>
          <nav aria-label="Primary" className="hidden items-center gap-7 text-[13.5px] font-semibold text-ink/65 lg:flex">
            <a href="#pipeline" className="transition-colors hover:text-ink">Pipeline</a>
            <a href="#cli" className="transition-colors hover:text-ink">CLI</a>
            <a href="#modes" className="transition-colors hover:text-ink">Modes</a>
            <a href="#voices" className="transition-colors hover:text-ink">Voices</a>
            <a href="#skill" className="transition-colors hover:text-ink">Agent skill</a>
          </nav>
          <div className="flex items-center gap-2.5">
            <a
              href="https://github.com/tanushbhootra576/vidsmith"
              target="_blank"
              rel="noreferrer"
              className="hidden rounded-full border border-ink/15 px-4 py-2 text-[13px] font-bold text-ink transition hover:border-ink sm:inline-flex"
            >
              GitHub
            </a>
            <button type="button" onClick={onOpenStudio} className="btn btn-signal !px-4 !py-2.5 !text-[13px]">
              <Clapperboard size={15} /> Open Studio
            </button>
          </div>
        </div>
      </header>

      <main id="main">
        {/* ---------------- hero ---------------- */}
        <section id="top" className="paper-grid relative border-b border-ink/10">
          <div className="pointer-events-none absolute -left-24 top-16 h-72 w-72 rounded-full bg-signal/15 blur-3xl" aria-hidden="true" />
          <div className="mx-auto grid max-w-7xl items-center gap-12 px-5 pb-16 pt-12 sm:px-8 lg:grid-cols-[1.04fr_0.96fr] lg:gap-8 lg:pb-24 lg:pt-16">
            <div className="animate-rise">
              <span className="inline-flex items-center gap-2 rounded-full border border-ink/15 bg-bone px-3 py-1.5 font-mono text-[10.5px] font-semibold uppercase tracking-[0.16em] text-ink/75">
                <span className="h-1.5 w-1.5 rounded-full bg-signal" />
                Open source · CLI + Studio + Agent skill
              </span>
              <h1 className="display-title mt-6 text-[clamp(3rem,8.4vw,5.7rem)]">
                Make video
                <br />
                like you <span className="serif-accent text-signal">ship</span> code.
              </h1>
              <p className="mt-6 max-w-xl text-[17px] leading-relaxed text-ink/70">
                Vidsmith turns one spec into a finished short video: script, neural voiceover, live app capture,
                burned-in captions, music, MP4 export, and an automated quality report. Drive it from the terminal,
                the browser studio, or your coding agent.
              </p>
              <div className="mt-8 flex flex-wrap items-center gap-3">
                <button type="button" onClick={onOpenStudio} className="btn btn-signal !px-5 !py-3.5 !text-[15px]">
                  Open the Web Studio <ChevronRight size={17} />
                </button>
                <a href="#cli" className="btn btn-ghost !px-5 !py-3.5 !text-[15px]">
                  <Terminal size={16} /> See the CLI
                </a>
              </div>
              <dl className="mt-10 grid max-w-xl grid-cols-2 gap-x-6 gap-y-4 border-t border-ink/12 pt-6 sm:grid-cols-4">
                {[
                  ['60', 'fps frame-stepped render'],
                  ['8', 'neural voices, 3 accents'],
                  ['3', 'aspect ratios per spec'],
                  ['-14', 'LUFS mastered audio'],
                ].map(([big, small]) => (
                  <div key={small}>
                    <dt className="font-display text-2xl font-extrabold tracking-tight">{big}</dt>
                    <dd className="mt-0.5 text-[11.5px] leading-snug text-ink/60">{small}</dd>
                  </div>
                ))}
              </dl>
            </div>

            {/* hero visual */}
            <div className="relative mx-auto flex h-[460px] w-full max-w-[520px] items-center justify-center sm:h-[540px]" aria-hidden="true">
              <div className="absolute inset-6 rounded-[32px] border border-ink/10 bg-bone/60" />
              <div className="absolute left-1/2 top-1/2 h-[330px] w-[330px] -translate-x-1/2 -translate-y-1/2 rounded-full border border-dashed border-ink/15 animate-spin-slow" />

              {/* landscape browser capture card */}
              <div className="animate-floaty absolute left-0 top-8 w-[68%] overflow-hidden rounded-2xl border border-ink/15 bg-ink shadow-[0_24px_60px_-28px_rgba(13,13,18,0.7)] sm:left-[-16px]" style={{ ['--rot' as string]: '-4deg' }}>
                <div className="flex items-center gap-2 border-b border-white/10 px-3 py-2.5">
                  <span className="flex gap-1.5">
                    <span className="h-2 w-2 rounded-full bg-signal" />
                    <span className="h-2 w-2 rounded-full bg-acid/80" />
                    <span className="h-2 w-2 rounded-full bg-white/25" />
                  </span>
                  <span className="ml-1 flex-1 truncate rounded-md bg-white/8 px-2 py-1 font-mono text-[9px] text-white/50">localhost:5173 / dashboard</span>
                </div>
                <div className="dot-grid relative px-4 pb-4 pt-3">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-[9px] font-semibold uppercase tracking-[0.2em] text-acid">live capture</span>
                    <span className="font-mono text-[9px] text-white/45">scene 03 / 06</span>
                  </div>
                  <div className="mt-3 grid grid-cols-[1.15fr_0.85fr] gap-3">
                    <div className="space-y-2">
                      <div className="h-2.5 w-4/5 rounded-full bg-white/80" />
                      <div className="h-2.5 w-3/5 rounded-full bg-white/30" />
                      <div className="mt-3 space-y-1.5">
                        {[88, 72, 80, 56].map((w, i) => (
                          <div key={i} className="flex items-center gap-2">
                            <span className="h-3.5 w-3.5 rounded-[4px] border border-signal/70 bg-signal/20" />
                            <div className="h-1.5 rounded-full bg-white/18" style={{ width: `${w}%` }} />
                          </div>
                        ))}
                      </div>
                    </div>
                    <div className="rounded-xl border border-white/10 bg-gradient-to-br from-signal/35 via-white/5 to-transparent p-3">
                      <div className="h-1.5 w-1/2 rounded-full bg-white/40" />
                      <div className="mt-2 font-display text-[28px] font-extrabold leading-none text-white">2.4x</div>
                      <div className="mt-1 font-mono text-[8px] uppercase tracking-widest text-white/45">faster cut</div>
                      <div className="mt-4 flex items-end gap-1">
                        {[16, 28, 22, 36, 30, 46].map((h, i) => (
                          <span key={i} className="w-2 rounded-sm bg-signal/80" style={{ height: h }} />
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* phone short */}
              <div className="animate-floaty absolute bottom-2 right-2 w-[168px] overflow-hidden rounded-[26px] border-[5px] border-ink bg-ink shadow-[0_30px_60px_-22px_rgba(13,13,18,0.75)] sm:right-3 sm:w-[184px]" style={{ ['--rot' as string]: '4deg', animationDelay: '0.8s' }}>
                <div className="relative aspect-[9/16] bg-[#16161c]">
                  <div className="absolute inset-0 bg-[radial-gradient(circle_at_72%_18%,rgba(255,90,42,0.55)_0,transparent_46%),radial-gradient(circle_at_18%_84%,rgba(255,90,42,0.22)_0,transparent_42%)]" />
                  <div className="absolute inset-x-0 top-0 flex items-center justify-between px-3 pt-3 font-mono text-[7.5px] uppercase tracking-[0.18em] text-white/55">
                    <span>Vidsmith</span>
                    <span>Hook 1/6</span>
                  </div>
                  <div className="absolute inset-0 flex flex-col items-center justify-center px-4 text-center">
                    <span className="text-3xl">⏱️</span>
                    <p className="mt-3 font-display text-[15px] font-extrabold leading-tight text-white">
                      Stop scrolling. These 3 shortcuts save an hour a day.
                    </p>
                  </div>
                  <div className="absolute inset-x-3 bottom-4">
                    <div className="mb-2.5 text-center">
                      <span className="inline-block rounded-md bg-signal px-2.5 py-1 font-display text-[11px] font-black uppercase leading-none text-ink">
                        {heroCaptions[heroCaptionIdx]}
                      </span>
                    </div>
                    <div className="h-1 overflow-hidden rounded-full bg-white/15">
                      <div className="h-full w-2/3 rounded-full bg-signal" />
                    </div>
                  </div>
                </div>
              </div>

              {/* floating status chips */}
              <div className="animate-floaty absolute right-0 top-2 rounded-xl border border-ink/12 bg-bone px-3 py-2.5 shadow-lg" style={{ ['--rot' as string]: '2deg', animationDelay: '0.4s' }}>
                <div className="flex items-center gap-2">
                  <span className="flex h-5 w-5 items-center justify-center rounded-full bg-emerald-600 text-white"><Check size={11} strokeWidth={3} /></span>
                  <div>
                    <p className="font-mono text-[9px] font-bold uppercase tracking-widest text-ink/70">eval.json</p>
                    <p className="text-[11px] font-bold text-ink">All checks passed</p>
                  </div>
                </div>
              </div>
              <div className="animate-floaty absolute bottom-16 left-1 rounded-xl border border-ink/12 bg-bone px-3 py-2.5 shadow-lg sm:left-[-8px]" style={{ ['--rot' as string]: '2deg', animationDelay: '1.2s' }}>
                <p className="font-mono text-[9px] font-bold uppercase tracking-widest text-ink/55">rendering</p>
                <p className="mt-0.5 flex items-center gap-1.5 font-mono text-[11px] font-bold text-ink"><Video size={12} className="text-signal" /> 1080×1920 · 30fps</p>
              </div>
            </div>
          </div>
        </section>

        {/* ---------------- marquee ---------------- */}
        <div className="overflow-hidden border-b border-ink/10 bg-ink py-3.5 text-cream">
          <div className="flex w-max animate-marquee items-center gap-8 font-mono text-[11px] font-semibold uppercase tracking-[0.22em] text-cream/70">
            {[0, 1].map((dup) => (
              <div key={dup} className="flex shrink-0 items-center gap-8" aria-hidden={dup === 1}>
                {['Script', 'Neural voice', 'Live capture', 'Captions', 'Beat sync', 'MP4 master', 'Eval gate', 'Review studio', 'All formats'].map((item) => (
                  <span key={item} className="flex items-center gap-8">
                    {item} <Sparkles size={12} className="text-signal" />
                  </span>
                ))}
              </div>
            ))}
          </div>
        </div>

        {/* ---------------- pipeline ---------------- */}
        <section id="pipeline" className="border-b border-ink/10 bg-bone">
          <div className="mx-auto max-w-7xl px-5 py-20 sm:px-8 sm:py-28">
            <div className="flex flex-col justify-between gap-6 md:flex-row md:items-end">
              <div>
                <p className="eyebrow text-signal">01 / Pipeline</p>
                <h2 className="display-title mt-3 max-w-2xl text-[clamp(2.2rem,5vw,3.7rem)]">
                  One command from idea to <span className="serif-accent">finished</span> cut.
                </h2>
              </div>
              <p className="max-w-sm text-[15px] leading-relaxed text-ink/65">
                Nine focused modules run in sequence, each writing real artifacts you can inspect, edit, and re-render.
              </p>
            </div>

            <ol className="mt-14 grid gap-px overflow-hidden rounded-2xl border border-ink/12 bg-ink/12 md:grid-cols-2 xl:grid-cols-4">
              {PIPELINE.map((p) => (
                <li key={p.step} className="group relative flex flex-col bg-bone p-6 transition-colors hover:bg-paper">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-[11px] font-semibold tracking-[0.2em] text-signal">{p.step}</span>
                    <span className="rounded-full border border-ink/12 px-2.5 py-1 font-mono text-[10px] text-ink/60">{p.module}</span>
                  </div>
                  <h3 className="mt-10 font-display text-[22px] font-extrabold tracking-tight">{p.title}</h3>
                  <p className="mt-2.5 text-[14px] leading-relaxed text-ink/65">{p.body}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* ---------------- CLI command center ---------------- */}
        <section id="cli" className="relative overflow-hidden bg-ink text-cream">
          <div className="dot-grid absolute inset-0 opacity-60" aria-hidden="true" />
          <div className="pointer-events-none absolute -right-24 top-10 h-80 w-80 rounded-full bg-signal/20 blur-3xl" aria-hidden="true" />
          <div className="relative mx-auto max-w-7xl px-5 py-20 sm:px-8 sm:py-28">
            <div className="grid gap-12 lg:grid-cols-[0.82fr_1.18fr] lg:gap-16">
              <div>
                <p className="eyebrow text-signal">02 / Terminal</p>
                <h2 className="display-title mt-3 text-[clamp(2.2rem,5vw,3.7rem)] text-cream">
                  A whole studio in <span className="serif-accent text-acid">one</span> command.
                </h2>
                <p className="mt-5 max-w-md text-[15px] leading-relaxed text-cream/65">
                  Pick a workflow, copy the command, and run it in your project. Every run writes video, captions,
                  a project manifest, a posting pack, and an evaluation report.
                </p>
                <div className="mt-8 space-y-3">
                  {[
                    ['Web Studio', 'Write, preview, and export short clips in the browser. No install needed for the visual pass.'],
                    ['CLI engine', 'FFmpeg-backed MP4 rendering with neural voiceover, live capture, and audio mastering.'],
                    ['Agent skill', 'Install once, then ask your coding agent to make the video for you.'],
                  ].map(([title, body], i) => (
                    <div key={title} className="flex gap-3.5 rounded-2xl border border-white/10 bg-white/[0.035] p-4">
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-white/15 font-mono text-[11px] text-signal">0{i + 1}</span>
                      <div>
                        <p className="text-sm font-bold text-cream">{title}</p>
                        <p className="mt-0.5 text-[13px] leading-relaxed text-cream/55">{body}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="min-w-0">
                <div role="tablist" aria-label="Command presets" className="flex flex-wrap gap-2">
                  {PRESETS.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      role="tab"
                      aria-selected={presetId === p.id}
                      onClick={() => setPresetId(p.id)}
                      className={`rounded-full px-4 py-2 text-[13px] font-bold transition ${
                        presetId === p.id
                          ? 'bg-signal text-white'
                          : 'border border-white/15 text-cream/65 hover:border-white/40 hover:text-cream'
                      }`}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>

                <div className="mt-4 overflow-hidden rounded-2xl border border-white/12 bg-[#0a0a0f] shadow-2xl shadow-black/40">
                  <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
                    <div className="flex items-center gap-2 font-mono text-[11px] text-cream/45">
                      <span className="flex gap-1.5">
                        <span className="h-2.5 w-2.5 rounded-full bg-signal/90" />
                        <span className="h-2.5 w-2.5 rounded-full bg-acid/70" />
                        <span className="h-2.5 w-2.5 rounded-full bg-white/20" />
                      </span>
                      <span className="ml-2">bash · vidsmith</span>
                    </div>
                    <CopyButton value={preset.command} k={`preset-${preset.id}`} copiedKey={copiedKey} onCopy={copy} dark />
                  </div>
                  <div className="px-4 py-5 font-mono text-[12.5px] leading-relaxed sm:px-5 sm:text-[13.5px]">
                    <p className="break-words">
                      <span className="mr-2 select-none text-signal">$</span>
                      <span className="text-cream">{preset.command}</span>
                    </p>
                  </div>
                </div>

                <p className="mt-4 text-[14px] leading-relaxed text-cream/65">{preset.blurb}</p>
                <div className="mt-4 flex flex-wrap gap-2">
                  {preset.outputs.map((o) => (
                    <span key={o} className="rounded-lg border border-white/12 bg-white/[0.04] px-2.5 py-1 font-mono text-[11px] text-acid/90">
                      {o}
                    </span>
                  ))}
                </div>

                <div className="mt-6 flex flex-wrap items-center gap-3 text-[13px] text-cream/55">
                  <span className="inline-flex items-center gap-1.5"><Clock size={14} className="text-signal" /> Frame-stepped output</span>
                  <span className="text-white/20">·</span>
                  <span className="inline-flex items-center gap-1.5"><Download size={14} className="text-signal" /> Local files only</span>
                  <span className="text-white/20">·</span>
                  <span className="inline-flex items-center gap-1.5"><Code size={14} className="text-signal" /> Node.js + FFmpeg</span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* ---------------- modes ---------------- */}
        <section id="modes" className="border-b border-ink/10 bg-paper">
          <div className="mx-auto max-w-7xl px-5 py-20 sm:px-8 sm:py-28">
            <div className="flex flex-col justify-between gap-6 md:flex-row md:items-end">
              <div>
                <p className="eyebrow text-signal">03 / Modes</p>
                <h2 className="display-title mt-3 max-w-2xl text-[clamp(2.2rem,5vw,3.7rem)]">
                  Different videos need <span className="serif-accent">different</span> bones.
                </h2>
              </div>
              <p className="max-w-sm text-[15px] leading-relaxed text-ink/65">
                Each mode changes the scene structure, layout, pacing, and call to action so the result fits the job.
              </p>
            </div>

            <div className="mt-12 grid gap-6 lg:grid-cols-[300px_minmax(0,1fr)]">
              <div role="tablist" aria-label="Video modes" className="flex flex-col gap-2">
                {(Object.keys(MODES) as ModeId[]).map((id, i) => {
                  const m = MODES[id]
                  const active = activeMode === id
                  return (
                    <button
                      key={id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setActiveMode(id)}
                      className={`group rounded-2xl border px-4 py-4 text-left transition ${
                        active ? 'border-ink bg-ink text-cream shadow-lg' : 'border-ink/12 bg-bone text-ink hover:border-ink/35'
                      }`}
                    >
                      <span className={`font-mono text-[10px] uppercase tracking-[0.2em] ${active ? 'text-signal' : 'text-ink/40'}`}>0{i + 1}</span>
                      <span className="mt-1 flex items-center justify-between gap-3">
                        <span className="font-display text-[19px] font-extrabold tracking-tight">{m.label}</span>
                        <ChevronRight size={17} className={`transition ${active ? 'translate-x-0.5 text-signal' : 'text-ink/30 group-hover:translate-x-0.5'}`} />
                      </span>
                      <span className={`mt-1 block text-[12.5px] leading-snug ${active ? 'text-cream/60' : 'text-ink/55'}`}>{m.title}</span>
                    </button>
                  )
                })}
                <div className="mt-2 rounded-2xl border border-dashed border-ink/20 p-4 text-[12.5px] leading-relaxed text-ink/55">
                  Browser studio covers script, voice personas, captions, and visual themes. The CLI adds live capture and MP4 master.
                </div>
              </div>

              <div className="overflow-hidden rounded-3xl border border-ink/12 bg-bone shadow-[0_30px_60px_-42px_rgba(13,13,18,0.5)]">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-ink/10 px-5 py-4">
                  <div>
                    <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-ink/45">Storyboard preview</p>
                    <h3 className="mt-1 font-display text-xl font-extrabold tracking-tight">{mode.title}</h3>
                  </div>
                  <span className="rounded-full bg-ink px-3 py-1.5 font-mono text-[10.5px] text-cream">mode: {activeMode}</span>
                </div>

                <div className="paper-grid p-4 sm:p-6">
                  <div className="flex items-center gap-2 overflow-hidden rounded-xl border border-ink/10 bg-ink p-2.5">
                    <span className="flex gap-1.5 pl-1.5">
                      <span className="h-2 w-2 rounded-full bg-signal" />
                      <span className="h-2 w-2 rounded-full bg-white/25" />
                      <span className="h-2 w-2 rounded-full bg-white/25" />
                    </span>
                    <span className="ml-1 flex-1 truncate rounded-md bg-white/8 px-2 py-1 text-center font-mono text-[9.5px] text-white/45">
                      vidsmith.local / {activeMode}
                    </span>
                  </div>

                  <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-5">
                    {mode.flow.map((scene, i) => (
                      <div
                        key={scene}
                        className="animate-pop relative flex aspect-[4/5] flex-col justify-between overflow-hidden rounded-xl border border-ink/10 p-2.5"
                        style={{ background: mode.theme.bg, color: mode.theme.fg, animationDelay: `${i * 55}ms` }}
                      >
                        <div className="flex items-center justify-between font-mono text-[8px] uppercase tracking-widest opacity-60">
                          <span>0{i + 1}</span>
                          {i === 0 && <span className="h-1.5 w-1.5 rounded-full" style={{ background: mode.theme.accent }} />}
                        </div>
                        <div
                          className="absolute inset-0 opacity-40"
                          style={{ backgroundImage: `radial-gradient(circle at ${20 + i * 16}% ${25 + (i % 3) * 18}%, ${mode.theme.accent}55 0, transparent 52%)` }}
                        />
                        <div className="relative">
                          <span className="mb-1.5 block h-1.5 w-5 rounded-full" style={{ background: mode.theme.accent }} />
                          <p className="font-display text-[12px] font-extrabold leading-tight">{scene}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="grid gap-px border-t border-ink/10 bg-ink/10 sm:grid-cols-2">
                  <div className="bg-bone px-5 py-4">
                    <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-ink/45">Layout</p>
                    <p className="mt-1 text-sm font-semibold">{mode.layout}</p>
                  </div>
                  <div className="bg-bone px-5 py-4">
                    <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-ink/45">Pacing</p>
                    <p className="mt-1 text-sm font-semibold">{mode.pacing}</p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* ---------------- voices ---------------- */}
        <section id="voices" className="border-b border-ink/10 bg-bone">
          <div className="mx-auto max-w-7xl px-5 py-20 sm:px-8 sm:py-28">
            <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
              <div>
                <p className="eyebrow text-signal">04 / Voices</p>
                <h2 className="display-title mt-3 max-w-2xl text-[clamp(2.2rem,5vw,3.7rem)]">
                  Indian, US, and UK voices. <span className="serif-accent">Male</span> and female.
                </h2>
                <p className="mt-4 max-w-xl text-[15px] leading-relaxed text-ink/65">
                  The CLI maps every persona to a neural edge-tts voice with offline fallbacks. Voice clips are cached
                  by content hash, so iterating on visuals never re-synthesizes audio.
                </p>
              </div>
              <div className="flex flex-wrap gap-2" role="group" aria-label="Filter voices by accent">
                {([['all', 'All voices'], ['in', 'Indian'], ['us', 'US'], ['uk', 'UK']] as Array<[AccentFilter, string]>).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setAccentFilter(id)}
                    aria-pressed={accentFilter === id}
                    className={`rounded-full px-4 py-2 text-[13px] font-bold transition ${
                      accentFilter === id ? 'bg-ink text-cream' : 'border border-ink/15 text-ink/65 hover:border-ink'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="mt-10 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {voices.map((v) => (
                <article key={v.id} className="group rounded-2xl border border-ink/12 bg-paper p-4 transition hover:-translate-y-0.5 hover:border-ink/35 hover:shadow-[0_18px_36px_-28px_rgba(13,13,18,0.5)]">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="font-display text-lg font-extrabold tracking-tight">{v.name}</h3>
                      <p className="font-mono text-[10px] uppercase tracking-[0.15em] text-ink/50">{v.accentLabel} · {v.gender}</p>
                    </div>
                    <span className="flex h-8 w-8 items-center justify-center rounded-full bg-ink text-cream transition group-hover:bg-signal">
                      <Volume2 size={14} />
                    </span>
                  </div>
                  <div className="mt-5 flex h-10 items-end gap-[3px]" aria-hidden="true">
                    {v.wave.map((h, i) => (
                      <span key={i} className="w-full rounded-full bg-ink/20 transition-colors group-hover:bg-signal/70" style={{ height: `${h}%` }} />
                    ))}
                  </div>
                  <p className="mt-4 truncate border-t border-ink/10 pt-3 font-mono text-[10px] text-ink/50" title={v.engine}>{v.engine}</p>
                </article>
              ))}
            </div>
            <p className="mt-5 text-[12.5px] text-ink/50">
              Web Studio previews voices with your browser&apos;s speech engine. Install the CLI and run <code className="rounded bg-ink/8 px-1.5 py-0.5 font-mono text-[11px] text-ink/75">npm run video -- voices</code> to list every neural mapping.
            </p>
          </div>
        </section>

        {/* ---------------- features bento ---------------- */}
        <section className="border-b border-ink/10 bg-paper">
          <div className="mx-auto max-w-7xl px-5 py-20 sm:px-8 sm:py-28">
            <div className="max-w-2xl">
              <p className="eyebrow text-signal">05 / Under the hood</p>
              <h2 className="display-title mt-3 text-[clamp(2.2rem,5vw,3.7rem)]">
                Everything the edit <span className="serif-accent">actually</span> needs.
              </h2>
              <p className="mt-4 text-[15px] leading-relaxed text-ink/65">
                No placeholder pipeline. Each capability below is implemented in the engine and covered by the test suite.
              </p>
            </div>

            <div className="mt-12 grid gap-3 md:grid-cols-2 xl:grid-cols-4">
              {FEATURES.map((f, i) => {
                const Icon = f.icon
                const dark = i === 0 || i === 5
                return (
                  <article key={f.title} className={`flex flex-col rounded-2xl border p-5 ${dark ? 'border-ink bg-ink text-cream' : 'border-ink/12 bg-bone text-ink'}`}>
                    <span className={`flex h-9 w-9 items-center justify-center rounded-xl ${dark ? 'bg-signal text-white' : 'bg-ink text-cream'}`}>
                      <Icon size={16} />
                    </span>
                    <h3 className="mt-6 font-display text-[18px] font-extrabold tracking-tight">{f.title}</h3>
                    <p className={`mt-2 text-[13.5px] leading-relaxed ${dark ? 'text-cream/60' : 'text-ink/60'}`}>{f.body}</p>
                  </article>
                )
              })}
            </div>
          </div>
        </section>

        {/* ---------------- agent skill ---------------- */}
        <section id="skill" className="border-b border-ink/10 bg-ink text-cream">
          <div className="mx-auto grid max-w-7xl gap-12 px-5 py-20 sm:px-8 sm:py-28 lg:grid-cols-[1fr_1fr] lg:items-center">
            <div>
              <p className="eyebrow text-acid">06 / Agent skill</p>
              <h2 className="display-title mt-3 text-[clamp(2.2rem,5vw,3.6rem)] text-cream">
                Hand the whole edit to your <span className="serif-accent text-signal">coding</span> agent.
              </h2>
              <p className="mt-5 max-w-lg text-[15px] leading-relaxed text-cream/65">
                Install Vidsmith as a skill for OpenCode, Claude, or any agent that reads SKILL.md. It asks the
                clarifying questions, runs the engine, and leaves the finished package in your project.
              </p>

              <div className="mt-7 flex gap-2">
                {(['unix', 'win'] as const).map((os) => (
                  <button
                    key={os}
                    type="button"
                    onClick={() => setSkillOs(os)}
                    aria-pressed={skillOs === os}
                    className={`rounded-full px-4 py-2 font-mono text-[11px] font-semibold uppercase tracking-wider transition ${
                      skillOs === os ? 'bg-cream text-ink' : 'border border-white/15 text-cream/60 hover:text-cream'
                    }`}
                  >
                    {os === 'unix' ? 'macOS / Linux' : 'Windows'}
                  </button>
                ))}
              </div>
              <div className="mt-3 flex items-center justify-between gap-3 rounded-2xl border border-white/12 bg-[#0a0a0f] px-4 py-3.5">
                <code className="min-w-0 break-all font-mono text-[12.5px] text-acid/90">{skillCommand}</code>
                <CopyButton value={skillCommand} k="skill-cmd" copiedKey={copiedKey} onCopy={copy} dark />
              </div>
            </div>

            <div className="rounded-3xl border border-white/12 bg-white/[0.03] p-3">
              <div className="flex items-center gap-2 px-2 pb-3 pt-1">
                <Bot size={15} className="text-signal" />
                <span className="font-mono text-[11px] text-cream/50">prompt to your coding agent</span>
              </div>
              <pre className="overflow-x-auto rounded-2xl bg-[#0a0a0f] p-5 font-mono text-[12.5px] leading-relaxed text-cream/80 whitespace-pre-wrap">
{SKILL_PROMPT}
              </pre>
              <div className="grid grid-cols-2 gap-2 p-3 sm:grid-cols-4">
                {['script.txt', 'captions.srt', 'video.mp4', 'eval.json'].map((f) => (
                  <span key={f} className="rounded-xl border border-white/10 bg-white/[0.03] px-2.5 py-2 text-center font-mono text-[10.5px] text-cream/60">{f}</span>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* ---------------- final CTA ---------------- */}
        <section className="relative overflow-hidden bg-paper">
          <div className="pointer-events-none absolute inset-x-0 -bottom-24 h-72 bg-signal/15 blur-3xl" aria-hidden="true" />
          <div className="relative mx-auto max-w-7xl px-5 py-20 sm:px-8 sm:py-28">
            <div className="grain relative overflow-hidden rounded-[32px] border border-ink bg-ink px-6 py-14 text-center text-cream sm:px-12 sm:py-20">
              <div className="dot-grid absolute inset-0 opacity-50" aria-hidden="true" />
              <div className="relative">
                <p className="eyebrow text-signal">Ready when you are</p>
                <h2 className="display-title mx-auto mt-4 max-w-3xl text-[clamp(2.4rem,6vw,4.6rem)] text-cream">
                  Your next video is one <span className="serif-accent text-acid">command</span> away.
                </h2>
                <p className="mx-auto mt-5 max-w-xl text-[15px] leading-relaxed text-cream/65">
                  Start in the browser with no setup, or wire the CLI into your repo for voiced MP4s and live app captures.
                </p>
                <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
                  <button type="button" onClick={onOpenStudio} className="btn btn-signal !px-5 !py-3.5 !text-[15px]">
                    <Clapperboard size={16} /> Open the Web Studio
                  </button>
                  <a href="#cli" className="btn btn-outline-light !px-5 !py-3.5 !text-[15px]">
                    <Terminal size={16} /> Copy a CLI command
                  </a>
                </div>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-ink/10 bg-bone">
        <div className="mx-auto flex max-w-7xl flex-col gap-6 px-5 py-10 sm:px-8 md:flex-row md:items-center md:justify-between">
          <div>
            <Wordmark />
            <p className="mt-3 max-w-sm text-[13px] leading-relaxed text-ink/55">
              Open-source programmable video studio. Script, voice, capture, render, and evaluate without leaving your workflow.
            </p>
          </div>
          <div className="flex flex-wrap gap-x-8 gap-y-2 text-[13px] font-semibold text-ink/65">
            <a href="#pipeline" className="hover:text-ink">Pipeline</a>
            <a href="#cli" className="hover:text-ink">CLI</a>
            <a href="#modes" className="hover:text-ink">Modes</a>
            <a href="#voices" className="hover:text-ink">Voices</a>
            <a href="#skill" className="hover:text-ink">Agent skill</a>
            <a href="https://github.com/tanushbhootra576/vidsmith" target="_blank" rel="noreferrer" className="hover:text-ink">GitHub</a>
          </div>
        </div>
        <div className="border-t border-ink/10 px-5 py-5 text-center font-mono text-[10.5px] uppercase tracking-[0.16em] text-ink/40 sm:px-8">
          Vidsmith · built for people who ship
        </div>
      </footer>
    </div>
  )
}
