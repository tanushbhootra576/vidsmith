import { Command } from 'commander'
import chalk from 'chalk'
import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

const SESSION_DIR = join(tmpdir(), 'sastra-sessions')

export const statusCommand = new Command('status')
  .description('List all recorded sessions')
  .action(async () => {
    const sessions = await readdir(SESSION_DIR).catch(() => [])
    if (!sessions.length) { console.log(chalk.yellow('No sessions found')); return }
    console.log(chalk.bold('\nSastra Sessions:\n'))
    for (const id of sessions.sort().reverse()) {
      try {
        const meta = JSON.parse(await readFile(join(SESSION_DIR, id, 'session.json'), 'utf8'))
        const status = meta.status || 'recording'
        const dur = meta.stoppedAt ? Math.round((meta.stoppedAt - meta.startedAt) / 1000) : Math.round((Date.now() - meta.startedAt) / 1000)
        const tag = status === 'recorded' ? chalk.green('● recorded') : chalk.blue('● recording')
        console.log(`  ${id}  ${tag}  ${dur}s  ${meta.videoFile || ''}`)
      } catch { console.log(`  ${id}  ${chalk.red('● corrupt')}`) }
    }
  })