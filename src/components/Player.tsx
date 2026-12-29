import { useEffect, useRef, useState } from 'react'
import { Pause, Play, RotateCcw, Volume2, VolumeX } from 'lucide-react'
import { chunkText, formatClock } from '../lib/captions'
import { emojiFor, themeById } from '../lib/themes'
import { estimateSeconds } from '../lib/viral'
import { VOICE_PERSONAS, speak, stopSpeaking } from '../lib/voices'
import { useStudio } from '../store'

function isLight(hex: string): boolean {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim())
  if (!m) return false
  const n = parseInt(m[1], 16)
  return ((n >> 16) & 255) * 0.299 + ((n >> 8) & 255) * 0.587 + (n & 255) * 0.114 > 150
}

function patternStyle(seed: string, accent: string) {
  let h = 2166136261
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  const a = (Math.abs(h) % 360 + 360) % 360
  return {
    backgroundImage: `radial-gradient(circle at 22% 18%, ${accent}66 0, transparent 42%), radial-gradient(circle at 78% 72%, hsl(${a} 70% 55% / 0.35) 0, transparent 46%), repeating-linear-gradient(115deg, ${accent}26 0 2px, transparent 2px 34px)`,
  }
}

export default function Player({ compact = false }: { compact?: boolean }) {
  const { scenes, format, rate, pitch, voiceId, captionStyle, captionScale, emojis } = useStudio()
  const [playing, setPlaying] = useState(false)
  const [elapsed, setElapsed] = useState(0)
  const [voiceOn, setVoiceOn] = useState(true)
  const rafRef = useRef<number>(0)
  const lastSceneRef = useRef<string>('')
  const elapsedRef = useRef(0)

  const moveTo = (sec: number) => {
    const clamped = Math.max(0, Math.min(sec, total))
    elapsedRef.current = clamped
    setElapsed(clamped)
  }

  const durations = scenes.map((s) => estimateSeconds(s.text, rate))
  const total = durations.reduce((a, b) => a + b, 0)

  let sceneIdx = 0
  let sceneStart = 0
  let acc = 0
  for (let i = 0; i < scenes.length; i++) {
    if (elapsed < acc + durations[i] || i === scenes.length - 1) {
      sceneIdx = i
      sceneStart = acc
      break
    }
    acc += durations[i]
  }
  const scene = scenes[sceneIdx]

  useEffect(() => {
    if (!playing) return
    const startedAt = performance.now()
    const base = elapsedRef.current
    const tick = (now: number) => {
      const next = base + (now - startedAt) / 1000
      if (next >= total) {
        elapsedRef.current = total
        setElapsed(total)
        setPlaying(false)
        stopSpeaking()
        lastSceneRef.current = ''
        return
      }
      elapsedRef.current = next
      setElapsed(next)
      rafRef.current = requestAnimationFrame(tick)
    }
    rafRef.current = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(rafRef.current)
  }, [playing, total])

  // Speak each scene once when it becomes active. Pausing, seeking, toggling
  // voice, or changing voice settings clears the marker so the scene re-speaks.
  useEffect(() => {
    if (!playing || !voiceOn || !scene) {
      if (!playing) stopSpeaking()
      return
    }
    if (lastSceneRef.current === scene.id) return
    lastSceneRef.current = scene.id
    const persona = VOICE_PERSONAS.find((p) => p.id === voiceId) ?? VOICE_PERSONAS[3]
    speak(scene.text, persona, rate, pitch)
  }, [playing, voiceOn, scene, voiceId, rate, pitch])

  useEffect(() => {
    if (!playing) lastSceneRef.current = ''
  }, [playing])

  useEffect(() => () => stopSpeaking(), [])

  useEffect(() => {
    if (!voiceOn) {
      stopSpeaking()
      lastSceneRef.current = ''
    }
  }, [voiceOn])

  if (!scene) {
    return (
      <div className="player-empty">
        Add scenes in the Script step to see the preview.
      </div>
    )
  }

  const theme = themeById(scene.themeId)
  const light = isLight(theme.bg)
  const local = Math.max(0, elapsed - sceneStart)
  const chunks = chunkText(scene.text, 3)
  const per = durations[sceneIdx] / Math.max(1, chunks.length)
  const chunkIdx = Math.min(chunks.length - 1, Math.floor(local / per))
  const caption = (chunks[chunkIdx] ?? '').toUpperCase()

  const toggle = () => {
    if (!playing && elapsed >= total) {
      moveTo(0)
      lastSceneRef.current = ''
    }
    if (playing) {
      stopSpeaking()
      lastSceneRef.current = ''
      setPlaying(false)
    } else {
      setPlaying(true)
    }
  }

  const restart = () => {
    stopSpeaking()
    lastSceneRef.current = ''
    moveTo(0)
    setPlaying(true)
  }

  const jumpTo = (sec: number) => {
    stopSpeaking()
    lastSceneRef.current = ''
    moveTo(sec)
  }

  const aspect = format === '16:9' ? 'aspect-video' : format === '1:1' ? 'aspect-square' : 'aspect-[9/16]'
  const maxW = format === '16:9' ? 'max-w-3xl' : format === '1:1' ? 'max-w-sm' : 'max-w-[300px]'

  return (
    <div className="w-full">
      <div className={`relative mx-auto w-full ${maxW} ${aspect} overflow-hidden rounded-2xl border border-white/10 shadow-2xl shadow-black/50`} style={{ background: theme.bg, color: theme.fg }}>
        {scene.imageSeed ? (
          <>
            <div className="absolute inset-0" style={patternStyle(scene.imageSeed, theme.accent)} />
            <div className="absolute inset-0 bg-gradient-to-t from-black/45 via-transparent to-black/25" />
          </>
        ) : (
          <div className="absolute inset-0 opacity-70" style={{ backgroundImage: `radial-gradient(circle at 78% 18%, ${theme.accent}33 0, transparent 48%)` }} />
        )}
        <div className="relative flex h-full flex-col p-5">
          <div className="flex items-center justify-between font-mono text-[10px] font-semibold uppercase tracking-[0.18em]" style={{ color: scene.imageSeed ? '#f4f4f5' : theme.muted }}>
            <span>Vidsmith</span>
            <span>{scene.role} · {sceneIdx + 1}/{scenes.length}</span>
          </div>

          <div className="flex flex-1 flex-col items-center justify-center text-center">
            {emojis && <div className={`${compact ? 'text-5xl' : 'text-6xl'} leading-none drop-shadow-lg`}>{emojiFor(scene.visual)}</div>}
            <p className={`mt-4 font-display font-extrabold leading-tight ${format === '16:9' ? 'text-xl' : 'text-[24px]'}`}>
              {scene.text}
            </p>
            <p className="mt-3 max-w-[86%] text-[11px] uppercase tracking-wider" style={{ color: scene.imageSeed ? '#e4e4e7' : theme.muted }}>
              {scene.visual}
            </p>
          </div>

          {/* caption */}
          <div className="pb-1 pt-3 text-center">
            {captionStyle === 'bold' && (
              <span
                className="inline-block rounded-lg px-3 py-1.5 font-display font-black uppercase leading-tight"
                style={{
                  background: theme.accent,
                  color: light ? (theme.id === 'signal' || theme.id === 'charcoal' ? '#fff' : '#111116') : '#111116',
                  fontSize: `${18 * captionScale}px`,
                }}
              >
                {caption}
              </span>
            )}
            {captionStyle === 'clean' && (
              <span
                className="font-display font-bold uppercase leading-tight"
                style={{ color: scene.imageSeed ? '#fff' : theme.fg, textShadow: '0 2px 10px rgba(0,0,0,.55)', fontSize: `${18 * captionScale}px` }}
              >
                {caption}
              </span>
            )}
            {captionStyle === 'neon' && (
              <span
                className="font-display font-black uppercase leading-tight"
                style={{ color: theme.accent, textShadow: `0 0 16px ${theme.accent}`, fontSize: `${18 * captionScale}px` }}
              >
                {caption}
              </span>
            )}
            {captionStyle === 'minimal' && (
              <span className="inline-block rounded-md bg-black/55 px-2.5 py-1 font-medium leading-tight text-white" style={{ fontSize: `${14 * captionScale}px` }}>
                {caption}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* controls */}
      <div className="mx-auto mt-4 w-full max-w-3xl">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={toggle}
            aria-label={playing ? 'Pause preview' : 'Play preview'}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-signal text-white transition hover:bg-signal-dark"
          >
            {playing ? <Pause size={17} /> : <Play size={17} className="ml-0.5" />}
          </button>
          <button
            type="button"
            onClick={restart}
            aria-label="Restart preview"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-line text-zinc-300 transition hover:border-signal hover:text-white"
          >
            <RotateCcw size={15} />
          </button>
          <button
            type="button"
            onClick={() => setVoiceOn((v) => !v)}
            aria-label="Toggle voiceover"
            aria-pressed={voiceOn}
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full border transition ${voiceOn ? 'border-signal text-signal' : 'border-line text-zinc-500'}`}
          >
            {voiceOn ? <Volume2 size={17} /> : <VolumeX size={17} />}
          </button>
          <span className="shrink-0 font-mono text-xs text-zinc-400">{formatClock(elapsed)} / {formatClock(total)}</span>
          <div
            role="slider"
            tabIndex={0}
            aria-label="Scrub preview timeline"
            aria-valuemin={0}
            aria-valuemax={Math.round(total)}
            aria-valuenow={Math.round(elapsed)}
            onKeyDown={(e) => {
              if (e.key === 'ArrowRight') jumpTo(elapsed + 1)
              if (e.key === 'ArrowLeft') jumpTo(elapsed - 1)
            }}
            className="relative h-2 flex-1 cursor-pointer rounded-full bg-panel2"
            onClick={(e) => {
              const r = e.currentTarget.getBoundingClientRect()
              jumpTo(((e.clientX - r.left) / r.width) * total)
            }}
          >
            <div className="absolute inset-y-0 left-0 rounded-full bg-signal" style={{ width: `${total ? (elapsed / total) * 100 : 0}%` }} />
          </div>
        </div>

        {!compact && (
          <div className="mt-3 flex gap-1" aria-label="Scene timeline">
            {scenes.map((s, i) => {
              let start = 0
              for (let k = 0; k < i; k++) start += durations[k]
              return (
                <button
                  type="button"
                  key={s.id}
                  onClick={() => jumpTo(start)}
                  title={`Scene ${i + 1}: ${s.role}`}
                  className={`h-9 overflow-hidden rounded-md border text-left transition ${i === sceneIdx ? 'border-signal bg-signal/15' : 'border-line bg-panel hover:border-zinc-500'}`}
                  style={{ flexGrow: Math.max(1, durations[i]) }}
                >
                  <span className="block truncate px-2 pt-2 font-mono text-[10px] font-semibold text-zinc-300">{s.role}</span>
                </button>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}
