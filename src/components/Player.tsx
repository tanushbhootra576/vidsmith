import { useEffect, useMemo, useRef, useState } from 'react'
import { Pause, Play, Volume2, VolumeX } from 'lucide-react'
import { chunkText, formatClock } from '../lib/captions'
import { emojiFor, themeById } from '../lib/themes'
import { estimateSeconds } from '../lib/viral'
import { VOICE_PERSONAS, speak, stopSpeaking } from '../lib/voices'
import { useStudio } from '../store'

export default function Player({ compact = false }: { compact?: boolean }) {
  const { scenes, format, rate, pitch, voiceId, captionStyle, captionScale } = useStudio()
  const [playing, setPlaying] = useState(false)
  const [elapsed, setElapsed] = useState(0)
  const [voiceOn, setVoiceOn] = useState(true)
  const rafRef = useRef<number>(0)
  const lastSceneRef = useRef<string>('')

  const durations = useMemo(() => scenes.map((s) => estimateSeconds(s.text, rate)), [scenes, rate])
  const total = durations.reduce((a, b) => a + b, 0)

  const { scene, sceneStart, sceneIdx } = useMemo(() => {
    let acc = 0
    for (let i = 0; i < scenes.length; i++) {
      if (elapsed < acc + durations[i] || i === scenes.length - 1) {
        return { scene: scenes[i], sceneStart: acc, sceneIdx: i }
      }
      acc += durations[i]
    }
    return { scene: scenes[0], sceneStart: 0, sceneIdx: 0 }
  }, [elapsed, scenes, durations])

  useEffect(() => {
    if (!playing) return
    let last = performance.now()
    const tick = (now: number) => {
      const dt = (now - last) / 1000
      last = now
      setElapsed((e) => {
        const next = e + dt
        if (next >= total) {
          setPlaying(false)
          stopSpeaking()
          return total
        }
        return next
      })
      rafRef.current = requestAnimationFrame(tick)
    }
    rafRef.current = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(rafRef.current)
  }, [playing, total])

  // voiceover per scene
  useEffect(() => {
    if (!playing || !voiceOn || !scene) return
    if (lastSceneRef.current === scene.id) return
    lastSceneRef.current = scene.id
    const persona = VOICE_PERSONAS.find((p) => p.id === voiceId) ?? VOICE_PERSONAS[3]
    speak(scene.text, persona, rate, pitch)
  }, [playing, voiceOn, scene, voiceId, rate, pitch])

  if (!scene) {
    return (
      <div className="rounded-2xl border border-line bg-panel p-8 text-center text-sm text-zinc-400">
        Add scenes in the Script step to see the preview.
      </div>
    )
  }

  const theme = themeById(scene.themeId)
  const local = Math.max(0, elapsed - sceneStart)
  const chunks = chunkText(scene.text, 3)
  const per = durations[sceneIdx] / Math.max(1, chunks.length)
  const chunkIdx = Math.min(chunks.length - 1, Math.floor(local / per))
  const caption = (chunks[chunkIdx] ?? '').toUpperCase()

  const toggle = () => {
    if (!playing && elapsed >= total) {
      setElapsed(0)
      lastSceneRef.current = ''
    }
    if (playing) stopSpeaking()
    setPlaying((p) => !p)
  }

  const jumpTo = (sec: number) => {
    setElapsed(Math.min(sec, total))
    lastSceneRef.current = ''
  }

  const aspect = format === '16:9' ? 'aspect-video' : format === '1:1' ? 'aspect-square' : 'aspect-[9/16]'
  const maxW = format === '16:9' ? 'max-w-3xl' : format === '1:1' ? 'max-w-md' : 'max-w-[340px]'

  return (
    <div className="w-full">
      <div className={`relative mx-auto w-full ${maxW} ${aspect} overflow-hidden rounded-2xl border border-line shadow-2xl`} style={{ background: theme.bg, color: theme.fg }}>
        {scene.imageSeed ? (
          <>
            <img
              src={`https://picsum.photos/seed/${encodeURIComponent(scene.imageSeed)}/900/1600`}
              alt=""
              className="absolute inset-0 h-full w-full object-cover opacity-50"
            />
            <div className="absolute inset-0 bg-black/35" />
          </>
        ) : null}
        <div className="relative flex h-full flex-col p-5">
          <div className="flex items-center justify-between text-[10px] font-bold tracking-widest" style={{ color: scene.imageSeed ? '#e4e4e7' : theme.muted }}>
            <span>SASTRA STUDIO</span>
            <span>{scene.role.toUpperCase()} · {sceneIdx + 1}/{scenes.length}</span>
          </div>

          <div className="flex flex-1 flex-col items-center justify-center text-center">
            <div className={`${compact ? 'text-6xl' : 'text-7xl'} leading-none`}>{emojiFor(scene.visual)}</div>
            <p className={`mt-5 font-display font-extrabold leading-tight ${format === '16:9' ? 'text-xl' : 'text-[26px]'}`}>
              {scene.text}
            </p>
            <p className="mt-3 max-w-[80%] text-xs" style={{ color: scene.imageSeed ? '#d4d4d8' : theme.muted }}>
              🎥 {scene.visual}
            </p>
          </div>

          {/* caption */}
          <div className="pb-2 pt-4 text-center">
            {captionStyle === 'bold' && (
              <span className="inline-block rounded-lg px-3 py-1.5 font-display font-black uppercase leading-tight" style={{ background: theme.accent, color: theme.bg === '#ff4d24' ? '#fff' : '#111116', fontSize: `${18 * captionScale}px` }}>
                {caption}
              </span>
            )}
            {captionStyle === 'clean' && (
              <span className="font-display font-bold uppercase leading-tight" style={{ color: scene.imageSeed ? '#fff' : theme.fg, textShadow: '0 2px 10px rgba(0,0,0,.6)', fontSize: `${18 * captionScale}px` }}>
                {caption}
              </span>
            )}
            {captionStyle === 'neon' && (
              <span className="font-display font-black uppercase leading-tight" style={{ color: theme.accent, textShadow: `0 0 14px ${theme.accent}`, fontSize: `${18 * captionScale}px` }}>
                {caption}
              </span>
            )}
            {captionStyle === 'minimal' && (
              <span className="inline-block rounded bg-black/45 px-2.5 py-1 font-medium leading-tight text-white" style={{ fontSize: `${14 * captionScale}px` }}>
                {caption}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* controls */}
      <div className="mx-auto mt-4 w-full max-w-3xl">
        <div className="flex items-center gap-3">
          <button
            onClick={toggle}
            aria-label={playing ? 'Pause preview' : 'Play preview'}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-signal text-white transition hover:bg-signal-dark"
          >
            {playing ? <Pause size={17} /> : <Play size={17} className="ml-0.5" />}
          </button>
          <button
            onClick={() => { setVoiceOn((v) => !v); stopSpeaking() }}
            aria-label="Toggle voiceover"
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full border transition ${voiceOn ? 'border-signal text-signal' : 'border-line text-zinc-400'}`}
          >
            {voiceOn ? <Volume2 size={17} /> : <VolumeX size={17} />}
          </button>
          <span className="shrink-0 font-mono text-xs text-zinc-400">{formatClock(elapsed)} / {formatClock(total)}</span>
          <div className="relative h-1.5 flex-1 cursor-pointer rounded-full bg-panel2" onClick={(e) => {
            const r = (e.currentTarget as HTMLDivElement).getBoundingClientRect()
            jumpTo(((e.clientX - r.left) / r.width) * total)
          }}>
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
                  key={s.id}
                  onClick={() => jumpTo(start)}
                  title={`Scene ${i + 1} — ${s.role}`}
                  className={`h-9 rounded-md border text-left transition ${i === sceneIdx ? 'border-signal bg-signal/20' : 'border-line bg-panel hover:border-zinc-500'}`}
                  style={{ flexGrow: Math.max(1, durations[i]) }}
                >
                  <span className="block truncate px-2 pt-1.5 text-[10px] font-semibold text-zinc-300">{s.role}</span>
                </button>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}
