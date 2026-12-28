import { Command } from 'commander'
import chalk from 'chalk'
import ora from 'ora'
import { listFiles, getSession } from '../../lib/recorder.js'
import { mkdir, writeFile, readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

const SESSION_DIR = join(tmpdir(), 'sastra-sessions')

export const stopCommand = new Command('stop')
  .description('Stop recording and prepare session for video generation')
  .option('-s, --session <id>', 'Session ID to stop (defaults to latest)')
  .action(async (opts) => {
    const spin = ora('Stopping recording...').start()
    try {
      let sessionId = opts.session
      if (!sessionId) {
        const sessions = await readdir(SESSION_DIR).catch(() => [])
        sessionId = sessions.sort().reverse()[0]
      }
      if (!sessionId) { spin.fail('No active session found'); process.exit(1) }

      const meta = await getSession(sessionId)
      if (!meta) { spin.fail(`Session ${sessionId} not found`); process.exit(1) }

      const files = await listFiles(meta.videoDir)
      const videoFile = files.find(f => f.endsWith('.webm'))
      if (!videoFile) { spin.fail('No video file found in session'); process.exit(1) }

      const finalMeta = { ...meta, stoppedAt: Date.now(), videoFile, status: 'recorded' }
      await writeFile(join(meta.videoDir, 'session.json'), JSON.stringify(finalMeta, null, 2))

      spin.succeed(chalk.green(`Recording stopped: ${sessionId}`))
      console.log(chalk.dim(`Video: ${join(meta.videoDir, videoFile)}`))
      console.log(chalk.dim('Next, generate the polished video:'))
      console.log(chalk.cyan('  sastra render'))
    } catch (err) {
      spin.fail(chalk.red('Failed to stop recording'))
      console.error(err.message)
      process.exit(1)
    }
  })