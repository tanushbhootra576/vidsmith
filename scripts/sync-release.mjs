#!/usr/bin/env node
// Synchronizes the source engine and skill into the distributable release bundle.
import { cp, mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const engineDir = join(root, 'engine')
const releaseDir = join(root, 'release', 'vidsmith-skill-engine')
const releaseEngine = join(releaseDir, 'engine')
const skillSrc = join(root, 'skill', 'vidsmith-video', 'SKILL.md')
const skillTargets = [
  join(root, '.opencode', 'skills', 'vidsmith-video', 'SKILL.md'),
  join(releaseDir, 'skill', 'vidsmith-video', 'SKILL.md'),
]

async function syncEngine() {
  await mkdir(join(releaseEngine, 'types'), { recursive: true })
  const entries = await readdir(engineDir, { withFileTypes: true })
  for (const entry of entries) {
    if (entry.isFile() && /\.(js|ps1|json)$/.test(entry.name) && entry.name !== 'package-lock.json') {
      await cp(join(engineDir, entry.name), join(releaseEngine, entry.name))
    }
  }
  const typeEntries = await readdir(join(engineDir, 'types'), { withFileTypes: true })
  for (const entry of typeEntries) {
    if (entry.isFile() && entry.name.endsWith('.js')) {
      await cp(join(engineDir, 'types', entry.name), join(releaseEngine, 'types', entry.name))
    }
  }
}

async function syncSkill() {
  const skill = await readFile(skillSrc, 'utf8')
  for (const target of skillTargets) {
    await mkdir(dirname(target), { recursive: true })
    await writeFile(target, skill)
  }
  for (const installer of ['install.ps1', 'install.sh']) {
    await cp(join(root, 'skill', installer), join(releaseDir, 'skill', installer))
  }
}

await syncEngine()
await syncSkill()
console.log('Synced engine and skill into release/vidsmith-skill-engine.')
