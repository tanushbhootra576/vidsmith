import { Command } from 'commander'
import chalk from 'chalk'
import ora from 'ora'
import { renderSession } from '../../lib/render.js'
import { readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

const SESSION_DIR = join(tmpdir(), 'sastra-sessions')

export const renderCommand = new Command('render')
  .description('Generate polished video from recorded session')
  .option('-s, --session <id>', 'Session ID to render (defaults to latest recorded)')
  .option('-o, --out <path>', 'Output video file path')
  .option('--voice <name>', 'Voice: zara, priya, meera, aarav, kabir, ryan', 'zara')
  .option('--format <fmt>', 'Output format: 9:16, 16:9, 1:1', '9:16')
  .option('--length <sec>', 'Target video length in seconds', '60')
  .option('--no-voiceover', 'Disable voiceover (captions only)')
  .action(async (opts) => {
    const spin = ora('Preparing render...').start()
    try {
      let sessionId = opts.session
      if (!sessionId) {
        const sessions = await readdir(SESSION_DIR).catch(() => [])
        const recorded = sessions.filter(s => {
          try { return JSON.parse(require('fs').readFileSync(join(SESSION_DIR, s, 'session.json'), 'utf8')).status === 'recorded' } catch { return false }
        })
        sessionId = recorded.sort().reverse()[0]
      }
      if (!sessionId) { spin.fail('No recorded session found. Run `sastra record` first.'); process.exit(1) }

      spin.text = 'Analyzing session & generating script...'
      const result = await renderSession({
        sessionId,
        voice: opts.voice,
        format: opts.format,
        targetLength: parseInt(opts.length, 10),
        voiceover: opts.voiceover,
        outPath: opts.out,
      })

      spin.succeed(chalk.green(`Video rendered: ${result.videoPath}`))
      console.log(chalk.dim(`Duration: ~${result.duration}s | Viral score: ${result.score}/100`))
      console.log(chalk.dim(`Script: ${result.scriptPath}`))
      console.log(chalk.dim(`Captions: ${result.srtPath}`))
    } catch (err) {
      spin.fail(chalk.red('Render failed'))
      console.error(err.message)
      process.exit(1)
    }
  })