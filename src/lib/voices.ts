export interface VoicePersona {
  id: string
  name: string
  gender: 'Male' | 'Female'
  accent: 'in' | 'us' | 'uk'
  label: string
  desc: string
  pitch: number
  rate: number
  bestFor: string
}

export const VOICE_PERSONAS: VoicePersona[] = [
  { id: 'aarav', name: 'Aarav', gender: 'Male', accent: 'in', label: 'Deep Storyteller', desc: 'Low, confident, documentary-style delivery.', pitch: 0.82, rate: 0.96, bestFor: 'Stories, facts, finance' },
  { id: 'kabir', name: 'Kabir', gender: 'Male', accent: 'us', label: 'Energetic Hype', desc: 'Fast, loud, high-energy creator voice.', pitch: 1.08, rate: 1.12, bestFor: 'Motivation, comedy, challenges' },
  { id: 'ryan', name: 'Ryan', gender: 'Male', accent: 'us', label: 'Calm Explainer', desc: 'Even, friendly teacher tone.', pitch: 0.95, rate: 1.0, bestFor: 'Tutorials, explainers' },
  { id: 'priya', name: 'Priya', gender: 'Female', accent: 'in', label: 'Warm Narrator', desc: 'Warm and clear, easy to listen to for minutes.', pitch: 1.0, rate: 0.98, bestFor: 'Lifestyle, health, stories' },
  { id: 'zara', name: 'Zara', gender: 'Female', accent: 'us', label: 'Bold Creator', desc: 'Direct, punchy, made for hooks.', pitch: 1.12, rate: 1.1, bestFor: 'Hooks, opinions, fashion' },
  { id: 'meera', name: 'Meera', gender: 'Female', accent: 'in', label: 'Soft & Slow', desc: 'Gentle, slow, great for evening content.', pitch: 0.9, rate: 0.88, bestFor: 'ASMR-style, meditation, poetry' },
]

const FEMALE_HINTS = ['female', 'zira', 'samantha', 'victoria', 'karen', 'moira', 'heera', 'priya', 'google us english', 'aria', 'jenny', 'neerja', 'swara']
const MALE_HINTS = ['male', 'david', 'daniel', 'alex', 'fred', 'thomas', 'ravi', 'google uk english male', 'christopher', 'george', 'prabhat']

export function pickBrowserVoice(persona: VoicePersona): SpeechSynthesisVoice | null {
  const voices = window.speechSynthesis?.getVoices() ?? []
  if (!voices.length) return null
  const hints = persona.gender === 'Female' ? FEMALE_HINTS : MALE_HINTS
  const match = voices.find((v) => hints.some((h) => v.name.toLowerCase().includes(h)))
  if (match) return match
  const en = voices.find((v) => v.lang.toLowerCase().startsWith('en'))
  return en ?? voices[0]
}

export function availableVoices(): SpeechSynthesisVoice[] {
  return window.speechSynthesis?.getVoices() ?? []
}

export function speak(text: string, persona: VoicePersona, rateMul = 1, pitchAdd = 0, onEnd?: () => void): boolean {
  if (!('speechSynthesis' in window)) return false
  window.speechSynthesis.cancel()
  const u = new SpeechSynthesisUtterance(text)
  const v = pickBrowserVoice(persona)
  if (v) u.voice = v
  u.pitch = Math.min(2, Math.max(0.4, persona.pitch + pitchAdd))
  u.rate = Math.min(2, Math.max(0.5, persona.rate * rateMul))
  if (onEnd) u.onend = onEnd
  window.speechSynthesis.speak(u)
  return true
}

export function stopSpeaking(): void {
  window.speechSynthesis?.cancel()
}
