// Vidsmith unified motion system — shared easing curves, durations, stagger rules,
// beat/word sync helpers, and transition style cap (<= 2 transition styles per video).

export const MOTION_PRESETS = {
  off: { energy: 0, pace: 1, camera: false, pulse: 0 },
  calm: { energy: 0.82, pace: 0.88, camera: true, pulse: 0.55 },
  smooth: { energy: 0.95, pace: 1.02, camera: true, pulse: 0.8 },
  steady: { energy: 1.1, pace: 1.12, camera: true, pulse: 1 },
  snappy: { energy: 1.42, pace: 1.42, camera: true, pulse: 1.18 },
  hype: { energy: 1.62, pace: 1.4, camera: true, pulse: 1.34 },
  wild: { energy: 2.0, pace: 1.62, camera: true, pulse: 1.55 },
}

export const MOTION_PRESET_NAMES = ['off', 'calm', 'smooth', 'steady', 'snappy', 'hype', 'wild']

export const MOTION_SYSTEM = {
  version: 3,
  presets: MOTION_PRESETS,
  easings: {
    enter: [0.16, 1, 0.3, 1],
    exit: [0.7, 0, 0.84, 0],
    standard: [0.4, 0, 0.2, 1],
    emphasis: [0.34, 1.56, 0.64, 1],
    snap: [0.22, 1, 0.36, 1],
    drift: [0.33, 0, 0.67, 1],
  },
  durations: {
    micro: 0.18,
    enter: 0.36,
    transition: 0.42,
    zoom: 0.55,
    exit: 0.24,
    camera: 0.9,
    lineStagger: 0.1,
  },
  stagger: {
    bullet: 0.14,
    node: 0.16,
    pill: 0.10,
    card: 0.18,
    maxStagger: 0.60,
  },
  camera: {
    baseScale: 0.018,
    pushScale: 0.032,
    pump: 0.0038,
    driftPx: 5,
    settlePunch: 0.026,
    pulseAttack: 0.07,
  },
  maxTransitionStyles: 2,
}

export function cubicBezierAt(p1x, p1y, p2x, p2y, t) {
  const clamped = Math.max(0, Math.min(1, t))
  const cx = 3 * p1x
  const bx = 3 * (p2x - p1x) - cx
  const ax = 1 - cx - bx
  const cy = 3 * p1y
  const by = 3 * (p2y - p1y) - cy
  const ay = 1 - cy - by

  let u = clamped
  for (let i = 0; i < 6; i++) {
    const x = ((ax * u + bx) * u + cx) * u - clamped
    const dx = (3 * ax * u + 2 * bx) * u + cx
    if (Math.abs(x) < 1e-5 || Math.abs(dx) < 1e-5) break
    u -= x / dx
  }
  u = Math.max(0, Math.min(1, u))
  return ((ay * u + by) * u + cy) * u
}

export function easeWith(name, t) {
  const curve = MOTION_SYSTEM.easings[name] || MOTION_SYSTEM.easings.standard
  return cubicBezierAt(curve[0], curve[1], curve[2], curve[3], t)
}

/**
 * Enforce at most `maxStyles` (default 2) distinct non-"none" transition styles per video.
 */
export function enforceTransitionCap(scenes = [], maxStyles = MOTION_SYSTEM.maxTransitionStyles, primaryStyle = 'fade') {
  const seen = []
  const fallback = primaryStyle && primaryStyle !== 'none' ? primaryStyle : 'fade'
  return (scenes || []).map((sc, idx) => {
    const raw = String(sc.transition || '').trim()
    if (!raw || raw === 'none') {
      return idx === 0 ? { ...sc, transition: 'fade' } : { ...sc, transition: 'none' }
    }
    if (!seen.includes(raw)) {
      if (seen.length < maxStyles) {
        seen.push(raw)
        return sc
      }
      const replacement = seen[seen.length - 1] || fallback
      return { ...sc, transition: replacement }
    }
    return sc
  })
}

/**
 * Compute beat-and-word-aligned reveal timestamps for a scene's bullets/nodes.
 */
export function computeRevealTimes({ sceneStart = 0, sceneDur = 4, count = 0, bpm = 120, cues = [] } = {}) {
  const safeBpm = Math.max(60, Math.min(200, Number(bpm) || 120))
  const beatSec = 60 / safeBpm
  const step = MOTION_SYSTEM.stagger.bullet
  const out = []
  const sceneCues = (cues || []).filter((c) => c.start >= sceneStart && c.start < sceneStart + sceneDur)
  for (let i = 0; i < count; i++) {
    const rawLocal = 0.28 + Math.min(MOTION_SYSTEM.stagger.maxStagger * (i + 1) / Math.max(1, count), i * step + 0.12)
    const cueMatch = sceneCues[i] ? (sceneCues[i].start - sceneStart) : null
    const targetLocal = cueMatch !== null && cueMatch > 0.1 ? cueMatch : rawLocal
    const snapped = Math.round(targetLocal / (beatSec * 0.5)) * (beatSec * 0.5)
    out.push(Math.max(0.15, Math.min(Math.max(0.2, sceneDur - 0.3), snapped)))
  }
  return out
}

/**
 * Return inline JS helpers so `render.js` browser canvas shares the exact same motion curves & timings.
 */
export function motionSystemInlineScript() {
  return `
var MOTION = ${JSON.stringify(MOTION_SYSTEM)};
function cubicBezier(p1x,p1y,p2x,p2y,t){
  var c=Math.max(0,Math.min(1,t));
  var cx=3*p1x,bx=3*(p2x-p1x)-cx,ax=1-cx-bx;
  var cy=3*p1y,by=3*(p2y-p1y)-cy,ay=1-cy-by;
  var u=c;
  for(var i=0;i<5;i++){
    var x=((ax*u+bx)*u+cx)*u-c;
    var dx=(3*ax*u+2*bx)*u+cx;
    if(Math.abs(x)<1e-4||Math.abs(dx)<1e-4)break;
    u-=x/dx;
  }
  u=Math.max(0,Math.min(1,u));
  return ((ay*u+by)*u+cy)*u;
}
function easeCurve(name,t){
  var k=MOTION.easings[name]||MOTION.easings.standard;
  return cubicBezier(k[0],k[1],k[2],k[3],t);
}
function easeOut(t){return easeCurve('enter',t);}
function easeInOut(t){return easeCurve('standard',t);}
function easeEmphasis(t){return easeCurve('emphasis',t);}
function easeSnap(t){return easeCurve('snap',t);}
function easeDrift(t){return easeCurve('drift',t);}
function motionPreset(){
  var k=String(CFG.motion||'').toLowerCase();
  if(k&&MOTION.presets&&MOTION.presets[k])return MOTION.presets[k];
  var g=String((CFG.design&&CFG.design.motionPace)||'');
  if(g==='calm')return MOTION.presets.calm;
  if(g==='snappy')return MOTION.presets.snappy;
  if(g==='smooth')return MOTION.presets.smooth;
  return MOTION.presets.steady;
}
`
}
