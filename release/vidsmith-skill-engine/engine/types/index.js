import { LAUNCH_TYPE, buildLaunchScenes, checkLaunchInputs } from './launch.js'
import { FEATURE_TYPE, buildFeatureScenes, checkFeatureInputs } from './feature.js'
import { HACKATHON_TYPE, buildHackathonScenes, checkHackathonInputs } from './hackathon.js'
import { WALKTHROUGH_TYPE, buildWalkthroughScenes, checkWalkthroughInputs } from './walkthrough.js'
import { TUTORIAL_TYPE, buildTutorialScenes, checkTutorialInputs } from './tutorial.js'
import { SHORT_TYPE, buildShortScenes, checkShortInputs } from './short.js'
import { WEBPAGE_TYPE, checkWebpageInputs } from './webpage.js'

export const VIDEO_TYPES = {
  launch: { ...LAUNCH_TYPE, buildScenes: buildLaunchScenes, checkInputs: checkLaunchInputs },
  feature: { ...FEATURE_TYPE, buildScenes: buildFeatureScenes, checkInputs: checkFeatureInputs },
  hackathon: { ...HACKATHON_TYPE, buildScenes: buildHackathonScenes, checkInputs: checkHackathonInputs },
  walkthrough: { ...WALKTHROUGH_TYPE, buildScenes: buildWalkthroughScenes, checkInputs: checkWalkthroughInputs },
  tutorial: { ...TUTORIAL_TYPE, buildScenes: buildTutorialScenes, checkInputs: checkTutorialInputs },
  short: { ...SHORT_TYPE, buildScenes: buildShortScenes, checkInputs: checkShortInputs },
  webpage: { ...WEBPAGE_TYPE, buildScenes: buildLaunchScenes, checkInputs: checkWebpageInputs },
}

export function getVideoType(mode) {
  const key = String(mode || 'launch').toLowerCase().trim()
  return VIDEO_TYPES[key] || VIDEO_TYPES.launch
}

export function validateTypeInputs(mode, spec = {}) {
  const key = String(mode || 'launch').toLowerCase().trim()
  const typeDef = VIDEO_TYPES[key]
  if (!typeDef) return { ok: true, missing: [] }
  const missing = typeDef.checkInputs(spec)
  return { ok: missing.length === 0, missing, type: typeDef }
}
