import type { Theme } from './types'

export const THEMES: Theme[] = [
  { id: 'charcoal', name: 'Charcoal', bg: '#16161c', fg: '#f4f4f5', accent: '#ff4d24', muted: '#8b8b96' },
  { id: 'signal', name: 'Signal', bg: '#ff4d24', fg: '#ffffff', accent: '#16161c', muted: '#ffd9cf' },
  { id: 'paper', name: 'Paper', bg: '#f4efe6', fg: '#1c1c22', accent: '#ff4d24', muted: '#7a7264' },
  { id: 'forest', name: 'Forest', bg: '#123527', fg: '#eef7f0', accent: '#7fe0a8', muted: '#8fb8a2' },
  { id: 'ocean', name: 'Ocean', bg: '#0d2f4a', fg: '#eaf5ff', accent: '#5cc8ff', muted: '#7ba7c9' },
  { id: 'blossom', name: 'Blossom', bg: '#f7e3ee', fg: '#33182a', accent: '#e0457b', muted: '#a97e96' },
  { id: 'midnight', name: 'Midnight', bg: '#141232', fg: '#eceaff', accent: '#ffd166', muted: '#8d89b8' },
  { id: 'sand', name: 'Sand', bg: '#e9c46a', fg: '#2b2118', accent: '#9c3d1e', muted: '#7c6a45' },
]

export function themeById(id: string): Theme {
  return THEMES.find((t) => t.id === id) ?? THEMES[0]
}

const EMOJI_RULES: Array<[RegExp, string]> = [
  [/money|rich|earn|business|startup|sales|profit|invest/i, '💸'],
  [/health|fit|gym|doctor|yoga|weight|diet|morning|habit/i, '🏃'],
  [/food|eat|recipe|cook|taste|meal/i, '🍳'],
  [/tech|code|ai|software|phone|laptop|app|agent|studio/i, '💻'],
  [/love|relationship|marriage|date|heart/i, '❤️'],
  [/travel|trip|flight|beach|mountain|city/i, '✈️'],
  [/study|school|exam|learn|student|book|read/i, '📚'],
  [/game|gaming|play|sport/i, '🎮'],
  [/music|song|singer|audio|voice/i, '🎵'],
  [/home|house|real estate|room/i, '🏠'],
  [/car|drive|bike|road/i, '🚗'],
  [/fashion|style|beauty|outfit/i, '🧥'],
  [/pet|dog|cat|animal/i, '🐾'],
  [/science|space|physics|lab/i, '🔬'],
  [/history|war|ancient|museum/i, '🏛️'],
  [/horror|ghost|scary|dark|night/i, '🌙'],
  [/time|clock|deadline|productiv/i, '⏱️'],
  [/idea|light|tip|trick|secret/i, '💡'],
]

export function emojiFor(visual: string, fallback = '🎬'): string {
  for (const [re, emoji] of EMOJI_RULES) if (re.test(visual)) return emoji
  return fallback
}
