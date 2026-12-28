import { Command } from 'commander'
import chalk from 'chalk'

const VOICES = [
  { id: 'aarav', name: 'Aarav', gender: 'Male', label: 'Deep Storyteller', desc: 'Low, confident, documentary-style' },
  { id: 'kabir', name: 'Kabir', gender: 'Male', label: 'Energetic Hype', desc: 'Fast, loud, high-energy' },
  { id: 'ryan', name: 'Ryan', gender: 'Male', label: 'Calm Explainer', desc: 'Even, friendly teacher tone' },
  { id: 'priya', name: 'Priya', gender: 'Female', label: 'Warm Narrator', desc: 'Warm and clear' },
  { id: 'zara', name: 'Zara', gender: 'Female', label: 'Bold Creator', desc: 'Direct, punchy, made for hooks' },
  { id: 'meera', name: 'Meera', gender: 'Female', label: 'Soft & Slow', desc: 'Gentle, slow, ASMR-style' },
]

export const voicesCommand = new Command('voices')
  .description('List available voices for voiceover')
  .action(() => {
    console.log(chalk.bold('\nAvailable voices:\n'))
    VOICES.forEach(v => {
      console.log(`  ${chalk.cyan(v.id.padEnd(8))} ${v.name.padEnd(8)} ${v.gender.padEnd(7)} ${chalk.bold(v.label)} — ${v.desc}`)
    })
    console.log('')
  })