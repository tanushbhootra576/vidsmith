import { Command } from 'commander'
import chalk from 'chalk'
import ora from 'ora'
import { startRecording } from '../../lib/recorder.js'

export const recordCommand = new Command('record')
  .description('Start recording your screen/terminal session')
  .option('-a, --audio', 'Record system audio (requires permission)', true)
  .option('-d, --dir <path>', 'Output directory for session')
  .action(async (opts) => {
    const spin = ora('Starting screen recorder...').start()
    try {
      const { sessionId, sessionPath } = await startRecording({
        audio: opts.audio,
        videoDir: opts.dir,
      })
      spin.succeed(chalk.green(`Recording started: ${sessionId}`))
      console.log(chalk.dim(`Session folder: ${sessionPath}`))
      console.log(chalk.dim('Do your coding work now. When done, run:'))
      console.log(chalk.cyan('  sastra stop'))
    } catch (err) {
      spin.fail(chalk.red('Failed to start recording'))
      console.error(err.message)
      process.exit(1)
    }
  })