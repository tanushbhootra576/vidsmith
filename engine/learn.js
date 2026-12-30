// Vidsmith learning ledger — persistent outcomes that make future runs smarter.
// Every finished render is scored from eval + critique, stored per direction,
// variant, mode, and idea, and reused to rank the next run's creative choices.
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'

export const LEDGER_VERSION = 1
export const MAX_RUNS = 200
export const PRIOR_REWARD = 0.78
export const PRIOR_WEIGHT = 2
const MAX_FAILURE_SIGS = 12

export function defaultLedgerPath() {
  const env = process.env.VIDSMITH_LEDGER_PATH
  if (env === 'off' || env === '0' || env === 'false') return null
  if (env) return env
  try {
    return join(homedir(), '.vidsmith', 'learning.json')
  } catch {
    return null
  }
}

export function emptyLedger() {
  return { version: LEDGER_VERSION, runs: [], arms: {}, failures: {}, ideaMemory: {} }
}

export function normalizeLedger(raw) {
  const data = raw && typeof raw === 'object' ? raw : {}
  const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {})
  return {
    version: LEDGER_VERSION,
    runs: Array.isArray(data.runs) ? data.runs.slice(-MAX_RUNS) : [],
    arms: obj(data.arms),
    failures: obj(data.failures),
    ideaMemory: obj(data.ideaMemory || data.ideas),
  }
}

export async function loadLedger(path = defaultLedgerPath()) {
  if (!path) return emptyLedger()
  const raw = await readFile(path, 'utf8').catch(() => '')
  if (!raw.trim()) return emptyLedger()
  try {
    return normalizeLedger(JSON.parse(raw))
  } catch {
    return emptyLedger()
  }
}

export async function saveLedger(ledger, path = defaultLedgerPath()) {
  if (!path) return false
  try {
    await mkdir(dirname(path), { recursive: true })
    const data = { ...normalizeLedger(ledger), updatedAt: new Date().toISOString() }
    await writeFile(path, JSON.stringify(data, null, 2))
    return true
  } catch {
    return false
  }
}

export function hash01(str) {
  let h = 2166136261
  const s = String(str || '')
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return (h >>> 0) / 4294967296
}

export function ideaKeyOf(idea) {
  return String(idea || '').trim().toLowerCase().replace(/\s+/g, ' ').slice(0, 90) || 'untitled'
}

export function outcomeScore({ checks = [], critique = null } = {}) {
  const list = Array.isArray(checks) ? checks : []
  const fails = list.filter((c) => c.status === 'FAIL').length
  const warns = list.filter((c) => c.status === 'WARN').length
  let reward = list.length ? 1 - fails * 0.32 - warns * 0.07 : 0.75
  let high = 0
  let med = 0
  if (critique) {
    high = Number(critique.highCount) || 0
    med = Number(critique.medCount) || 0
    reward -= high * 0.12 + med * 0.035
    if (critique.passed) reward += 0.06
  }
  reward = Math.max(0, Math.min(1, reward))
  return { reward: Number(reward.toFixed(4)), score: Math.round(reward * 100), fails, warns, high, med }
}

function bumpArm(arm, reward, clean) {
  const pulls = (Number(arm?.pulls) || 0) + 1
  const rewardSum = (Number(arm?.rewardSum) || 0) + reward
  return {
    pulls,
    rewardSum: Number(rewardSum.toFixed(4)),
    avgReward: Number((rewardSum / pulls).toFixed(4)),
    cleanRuns: (Number(arm?.cleanRuns) || 0) + (clean ? 1 : 0),
    fails: (Number(arm?.fails) || 0) + (clean ? 0 : 1),
    lastReward: reward,
    lastAt: new Date().toISOString(),
  }
}

export function recordOutcome(ledger, entry = {}) {
  const next = normalizeLedger(ledger)
  const checks = Array.isArray(entry.eval?.checks) ? entry.eval.checks : (Array.isArray(entry.checks) ? entry.checks : [])
  const critique = entry.critique || null
  const scored = outcomeScore({ checks, critique })
  const clean = scored.fails === 0 && scored.high === 0
  const vibe = String(entry.vibe || 'unknown')
  const variant = String(entry.variant || 'v0')
  const mode = String(entry.mode || 'short').toLowerCase()
  const format = String(entry.format || '')
  const failedChecks = checks.filter((c) => c.status === 'FAIL').map((c) => c.name)
  const warnedChecks = checks.filter((c) => c.status === 'WARN').map((c) => c.name)
  const problemSigs = Array.isArray(critique?.problems)
    ? critique.problems.map((p) => `${p.dimension}:${p.severity}`)
    : []
  const at = new Date().toISOString()

  for (const key of [vibe, `${vibe}/${variant}`]) {
    next.arms[key] = bumpArm(next.arms[key], scored.reward, clean)
  }

  const run = {
    at,
    idea: String(entry.idea || '').slice(0, 160),
    mode,
    format,
    vibe,
    variant,
    genes: entry.genes || null,
    reward: scored.reward,
    score: scored.score,
    fails: scored.fails,
    warns: scored.warns,
    high: scored.high,
    med: scored.med,
    clean,
    failedChecks,
    warnedChecks,
    problems: [...new Set(problemSigs)].slice(0, 8),
    durationSec: entry.durationSec ?? entry.eval?.durationSec ?? null,
  }
  next.runs.push(run)
  if (next.runs.length > MAX_RUNS) next.runs = next.runs.slice(-MAX_RUNS)

  if (!clean || failedChecks.length) {
    const failKey = `${mode}:${vibe}`
    const prev = next.failures[failKey] || { count: 0, signatures: {} }
    const signatures = { ...(prev.signatures || {}) }
    for (const sig of [...failedChecks, ...new Set(problemSigs)].slice(0, 6)) {
      signatures[sig] = (Number(signatures[sig]) || 0) + 1
    }
    const top = Object.entries(signatures)
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, MAX_FAILURE_SIGS)
    next.failures[failKey] = {
      count: (Number(prev.count) || 0) + 1,
      lastAt: at,
      signatures: Object.fromEntries(top),
    }
  }

  const ik = ideaKeyOf(entry.idea)
  const priorIdea = next.ideaMemory[ik] || {}
  next.ideaMemory[ik] = {
    lastVibe: vibe,
    lastVariant: variant,
    lastMode: mode,
    lastFormat: format,
    lastReward: scored.reward,
    lastAt: at,
    runs: (Number(priorIdea.runs) || 0) + 1,
  }

  return { ledger: next, run, scored }
}

export async function recordOutcomeToFile(entry, { path = defaultLedgerPath(), ledger = null } = {}) {
  if (!path) return null
  const base = ledger || (await loadLedger(path))
  const result = recordOutcome(base, entry)
  await saveLedger(result.ledger, path)
  return result
}

export function armStats(ledger, key) {
  const arm = ledger?.arms?.[key]
  const pulls = Math.max(0, Number(arm?.pulls) || 0)
  const rewardSum = Math.max(0, Number(arm?.rewardSum) || 0)
  const avg = pulls ? rewardSum / pulls : null
  const predicted = (rewardSum + PRIOR_REWARD * PRIOR_WEIGHT) / (pulls + PRIOR_WEIGHT)
  return { pulls, rewardSum, avg, predicted, fails: Number(arm?.fails) || 0 }
}

export function totalPulls(ledger) {
  return Object.entries(ledger?.arms || {})
    .filter(([key]) => !key.includes('/'))
    .reduce((sum, [, armValue]) => sum + (Number(armValue?.pulls) || 0), 0)
}

export function failurePenalty(ledger, vibe, mode) {
  const entry = ledger?.failures?.[`${String(mode || 'short').toLowerCase()}:${vibe}`]
  const count = Number(entry?.count) || 0
  return Math.min(0.45, count * 0.12)
}

export function ideaMemory(ledger, idea) {
  return ledger?.ideaMemory?.[ideaKeyOf(idea)] || null
}

/** 1-based distances from the end of ledger.runs to matching recent runs. */
export function recentUseDistances(ledger, match, window = 4) {
  const runs = Array.isArray(ledger?.runs) ? ledger.runs : []
  const max = Math.max(0, Number(window) || 0)
  const out = []
  if (typeof match !== 'function') return out
  for (let i = runs.length - 1, d = 1; i >= 0 && d <= max; i--, d++) {
    if (match(runs[i])) out.push(d)
  }
  return out
}

/**
 * Rank candidate arm ids (e.g. direction ids or "<vibe>/<variant>" keys) by
 * Bayesian-smoothed reward + UCB exploration - mode failure penalty + tie jitter.
 */
export function rankArms(ids = [], { ledger = null, mode = '', idea = '', seed = '', kind = 'direction', prior = PRIOR_REWARD } = {}) {
  const total = totalPulls(ledger)
  const list = (ids || []).map((id) => {
    const key = String(id)
    const stats = armStats(ledger, key)
    const smoothed = (stats.rewardSum + prior * PRIOR_WEIGHT) / (stats.pulls + PRIOR_WEIGHT)
    const explore = Math.sqrt((2 * Math.log(total + 2)) / (stats.pulls + 1)) * 0.06
    const penalty = kind === 'direction' ? failurePenalty(ledger, key, mode) : 0
    const jitter = (hash01(`${kind}|${key}|${idea}|${seed}`) - 0.5) * 0.025
    return {
      id: key,
      score: Number((smoothed + explore - penalty + jitter).toFixed(5)),
      pulls: stats.pulls,
      avgReward: stats.avg,
      predicted: Number(stats.predicted.toFixed(4)),
      penalty: Number(penalty.toFixed(3)),
    }
  })
  return list.sort((a, b) => b.score - a.score || a.id.localeCompare(b.id))
}

export function summarizeLedger(ledger) {
  const data = normalizeLedger(ledger)
  const arms = Object.entries(data.arms)
    .map(([key]) => {
      const stats = armStats(data, key)
      return {
        key,
        kind: key.includes('/') ? 'variant' : 'direction',
        pulls: stats.pulls,
        avgReward: stats.avg === null ? null : Number(stats.avg.toFixed(3)),
        predicted: Number(stats.predicted.toFixed(3)),
        fails: stats.fails,
      }
    })
    .sort((a, b) => b.pulls - a.pulls || b.predicted - a.predicted || a.key.localeCompare(b.key))
  const failures = Object.entries(data.failures).map(([key, f]) => ({
    key,
    count: Number(f?.count) || 0,
    signatures: f?.signatures || {},
    lastAt: f?.lastAt || '',
  }))
  return {
    version: data.version,
    totalRuns: data.runs.length,
    arms,
    failures,
    recentRuns: data.runs.slice(-10).reverse(),
    ideas: Object.keys(data.ideaMemory).length,
  }
}
