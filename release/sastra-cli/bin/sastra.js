#!/usr/bin/env node
// Sastra CLI — record session → auto-generate video
import { program } from 'commander'
import { recordCommand } from './commands/record.js'
import { stopCommand } from './commands/stop.js'
import { renderCommand } from './commands/render.js'
import { statusCommand } from './commands/status.js'
import { voicesCommand } from './commands/voices.js'
import chalk from 'chalk'

program
  .name('sastra')
  .description('Record your coding session → auto-generate a polished video with voiceover, captions, edits.')
  .version('1.0.0')

program.addCommand(recordCommand)
program.addCommand(stopCommand)
program.addCommand(renderCommand)
program.addCommand(statusCommand)
program.addCommand(voicesCommand)

program.parseAsync(process.argv).catch((err) => {
  console.error(chalk.red('Error:'), err.message)
  process.exit(1)
})