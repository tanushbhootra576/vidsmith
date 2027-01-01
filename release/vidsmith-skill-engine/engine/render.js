// Vidsmith renderer — headless Chromium composites scenes, live screen recording,
// cursor & zoom, captions, optional ambient audio, and Web Audio voiceover into video.webm.
import { existsSync } from 'node:fs'
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { chromium } from 'playwright'
import { THEMES, estimateSeconds, themeById } from './brain.js'
import { encodeFramesToMp4, synthesizeMusicWav, synthesizeSfxEventsWav } from './edit.js'
import { motionSystemInlineScript } from './motion.js'

export function videoSize(format, quality = '720p') {
  const hd = String(quality).toLowerCase() === '1080p'
  if (format === '16:9') return hd ? [1920, 1080] : [1280, 720]
  if (format === '1:1') return hd ? [1080, 1080] : [720, 720]
  return hd ? [1080, 1920] : [720, 1280]
}

export const FPS_OPTIONS = [24, 25, 30, 48, 50, 60]

export function normalizeFps(value, fallback = 30) {
  if (value === undefined || value === null || value === '') return fallback
  const n = Math.round(Number(value))
  return Number.isFinite(n) && n >= 12 && n <= 60 ? n : fallback
}

export function normalizeHexColor(value) {
  const m = /^#?([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.exec(String(value || '').trim())
  if (!m) return ''
  let hex = m[1].toLowerCase()
  if (hex.length === 3) hex = hex.split('').map((c) => c + c).join('')
  return `#${hex}`
}

export const TRANSITION_STYLES = [
  'fade', 'none', 'halftone', 'flash', 'zoom-morph', 'wipe', 'pan-slide',
  'slide-up', 'curtain', 'stripe-wipe', 'shutter', 'iris', 'glitch',
]

export const ATMOSPHERE_LEVELS = ['off', 'subtle', 'strong']

const MEDIA_MIME = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
}

function mediaContentType(filePath, fallback = 'video/webm') {
  const p = String(filePath || '').toLowerCase()
  const dot = p.lastIndexOf('.')
  return dot >= 0 ? (MEDIA_MIME[p.slice(dot)] || fallback) : fallback
}

function serveFile(filePath, contentType = null) {
  const type = contentType || mediaContentType(filePath, 'video/webm')
  const ext = type === 'image/png' ? '.png' : type === 'image/jpeg' ? '.jpg' : type.startsWith('image/') ? '.img' : '.webm'
  return new Promise((resolve, reject) => {
    const srv = createServer(async (req, res) => {
      try {
        const buf = await readFile(filePath)
        const headers = {
          'Content-Type': type,
          'Accept-Ranges': 'bytes',
          'Access-Control-Allow-Origin': '*',
        }
        const range = req.headers.range
        if (range) {
          const m = /^bytes=(\d*)-(\d*)$/.exec(String(range).trim())
          if (!m || (m[1] === '' && m[2] === '')) {
            res.writeHead(416, { ...headers, 'Content-Range': `bytes */${buf.length}` })
            res.end()
            return
          }
          let start = m[1] === '' ? Math.max(0, buf.length - Number(m[2])) : Number(m[1])
          let end = m[1] === '' || m[2] === '' ? buf.length - 1 : Number(m[2])
          start = Math.max(0, Math.min(start, buf.length - 1))
          end = Math.max(start, Math.min(end, buf.length - 1))
          res.writeHead(206, {
            ...headers,
            'Content-Range': `bytes ${start}-${end}/${buf.length}`,
            'Content-Length': end - start + 1,
          })
          res.end(buf.subarray(start, end + 1))
          return
        }
        res.writeHead(200, { ...headers, 'Content-Length': buf.length })
        res.end(buf)
      } catch (e) {
        res.writeHead(404)
        res.end(String(e.message))
      }
    })
    srv.on('error', reject)
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address()
      resolve({ url: `http://127.0.0.1:${addr.port}/media${ext}`, close: () => srv.close() })
    })
  })
}

const DEFAULT_DESIGN = {
  id: 'classic',
  name: 'Classic',
  displayFont: '"Segoe UI", system-ui, sans-serif',
  displayWeight: 700,
  bodyFont: '"Segoe UI", system-ui, sans-serif',
  bodyWeight: 500,
  monoFont: '"Consolas", "Courier New", monospace',
  displayTracking: '0px',
  uppercase: false,
  titleAlign: 'left',
  cardStyle: 'rounded',
  decoration: 'rule',
  transition: 'halftone',
  motionPace: 'steady',
  seed: 0,
}

function pageHtml({
  scenes,
  format,
  rate,
  clips = [],
  events = [],
  screenVideoUrl = '',
  customClipUrls = {},
  customImageUrls = {},
  idea = '',
  appUrl = '',
  captionStyle = 'clean',
  theme = 'editorial-light',
  customTheme = null,
  background = 'solid',
  frame = 'clean',
  badge = false,
  emojis = false,
  music = 'off',
  bpm = 120,
  snapToBeat = false,
  layout = 'default',
  quality = '720p',
  fps = 30,
  screenStartOffset = 0,
  logoDataUrl = '',
  musicTrack = null,
  design = null,
  defaultTransition = '',
  musicSeed = 0,
  accentColor = '',
  motion = '',
  grain = 'subtle',
  vignette = 'subtle',
  particles = true,
  watermark = '',
  sfx = true,
}) {
  const [W, H] = videoSize(format, quality)
  const safeAccent = normalizeHexColor(accentColor)
  const themes = safeAccent ? THEMES.map((t) => ({ ...t, accent: safeAccent })) : THEMES
  const baseTheme = themeById(theme, customTheme)
  const resolvedTheme = safeAccent ? { ...baseTheme, accent: safeAccent } : baseTheme
  const resolvedScenes = safeAccent ? scenes.map((s) => ({ ...s, accentColor: safeAccent })) : scenes
  const resolvedDesign = { ...DEFAULT_DESIGN, ...(design || {}) }
  const payload = JSON.stringify({
    scenes: resolvedScenes,
    W,
    H,
    rate,
    fps: normalizeFps(fps),
    themes,
    activeTheme: resolvedTheme,
    events,
    screenVideoUrl,
    customClipUrls,
    customImageUrls,
    idea,
    appUrl,
    captionStyle,
    background,
    frame,
    badge: Boolean(badge),
    emojis: Boolean(emojis),
    music,
    bpm: Math.max(60, Math.min(200, Number(bpm) || 120)),
    snapToBeat: Boolean(snapToBeat),
    layout,
    screenStartOffset,
    logoDataUrl,
    musicTrack,
    design: resolvedDesign,
    defaultTransition: defaultTransition || resolvedDesign.transition || 'halftone',
    musicSeed: Number(musicSeed) || 0,
    accentColor: safeAccent,
    motion: String(motion || '').toLowerCase(),
    grain: ATMOSPHERE_LEVELS.includes(grain) ? grain : 'subtle',
    vignette: ATMOSPHERE_LEVELS.includes(vignette) ? vignette : 'subtle',
    particles: particles !== false,
    watermark: String(watermark || '').trim().slice(0, 48),
    sfx: sfx !== false,
    clips: clips.map((c) => ({ offset: c.offset, duration: c.duration || 0, cues: c.cues || [], b64: c.b64, mime: c.mime })),
  }).replace(/</g, '\\u003c')

  return `<!doctype html><html><head><meta charset="utf-8">
<style>html,body{margin:0;background:#000}canvas{display:block}</style></head>
<body><canvas id="c" width="${W}" height="${H}"></canvas>
<script>
const CFG = ${payload};
window.__pct = 0; window.__done = false;
const themeById = (id) => CFG.themes.find(t => t.id === id) || CFG.activeTheme || CFG.themes[0];
function emojiFor(v){var s=String(v||'');var R=[[/money|rich|earn|business|startup|sales|profit/i,'💸'],[/health|fit|gym|doctor|yoga|weight|diet/i,'🏋️'],[/food|eat|recipe|cook|taste/i,'🍔'],[/tech|code|ai|software|phone|laptop|app|demo|studio/i,'💻'],[/love|relationship|marriage|date/i,'❤️'],[/travel|trip|flight|beach|mountain/i,'✈️'],[/study|school|exam|learn|student/i,'📚'],[/game|gaming/i,'🎮'],[/music|song/i,'🎵'],[/home|house/i,'🏠'],[/car|drive/i,'🚗'],[/fashion|style|beauty/i,'👗'],[/science|space/i,'🔬'],[/history|war|ancient/i,'🏛️']];for(var i=0;i<R.length;i++){if(R[i][0].test(s))return R[i][1];}return '🎬';}
function est(text){var w=String(text||'').trim().split(/\\s+/).filter(Boolean).length;return Math.max(1.2,(w/150)*60/Math.max(0.5,CFG.rate));}
function chunks(text,size){size=size||4;var ws=String(text||'').trim().split(/\\s+/).filter(Boolean);if(!ws.length)return [text];var weak={a:1,an:1,the:1,on:1,in:1,at:1,to:1,of:1,'for':1,by:1,or:1,and:1,'with':1};var out=[];var i=0;while(i<ws.length){var end=Math.min(ws.length,i+size);for(var k=i+1;k<end;k++){if(/[,;:.!?]$/.test(ws[k-1])){end=k;break;}}while(end<ws.length&&weak[ws[end-1].toLowerCase().replace(/[^a-z]/g,'')]){end++;}out.push(ws.slice(i,end).join(' '));i=end;}if(out.length>1){var lastLen=out[out.length-1].split(/\\s+/).length;if(lastLen<=2&&ws.length>=4){out[out.length-2]+=' '+out[out.length-1];out.pop();}}return out;}
function wrap(ctx,text,maxW){var words=String(text).split(/\\s+/).filter(Boolean);var lines=[];var line='';for(var i=0;i<words.length;i++){var t=line?line+' '+words[i]:words[i];if(ctx.measureText(t).width>maxW&&line){lines.push(line);line=words[i];}else line=t;}if(line)lines.push(line);return lines;}
function fitLines(ctx,text,maxW,opts){
  opts=opts||{};
  var size=Math.max(10,Math.round(opts.size||48));
  var minSize=Math.max(10,Math.round(opts.minSize||16));
  var maxLines=Math.max(1,opts.maxLines||4);
  var lineHeight=opts.lineHeight||1.18;
  var weight=opts.weight||700;
  var kind=opts.kind||'display';
  var lines=[];
  for(var attempt=0;attempt<28;attempt++){
    ctx.font=fontStr(size,weight,kind);
    lines=wrap(ctx,text,maxW);
    var widest=0;
    for(var i=0;i<lines.length;i++)widest=Math.max(widest,ctx.measureText(lines[i]).width);
    var fitsH=!opts.maxH||lines.length*size*lineHeight<=opts.maxH;
    if((lines.length<=maxLines&&widest<=maxW+0.5&&fitsH)||size<=minSize)break;
    size=Math.max(minSize,Math.floor(size*0.92));
  }
  return {size:size,lines:lines};
}
function rrPath(ctx,x,y,w,h,r){if(r<=0){ctx.rect(x,y,w,h);return;}ctx.moveTo(x+r,y);ctx.arcTo(x+w,y,x+w,y+h,r);ctx.arcTo(x+w,y+h,x,y+h,r);ctx.arcTo(x,y+h,x,y,r);ctx.arcTo(x,y,x+w,y,r);ctx.closePath();}
function rr(ctx,x,y,w,h,r){ctx.beginPath();rrPath(ctx,x,y,w,h,r);}
${motionSystemInlineScript()}
var D = CFG.design || {};
function pace(t){ var k = motionPreset().pace; return Math.max(0, Math.min(1, t * k)); }
function energy(){ return motionPreset().energy; }
function beatPulse(t){
  if (motionPreset().pulse <= 0) return 0;
  var bt = Math.max(0.18, BEAT_SEC || 0.5);
  var ph = ((t / bt) % 1 + 1) % 1;
  var atk = Math.min(1, ph / ((MOTION.camera && MOTION.camera.pulseAttack) || 0.07));
  atk = atk * atk * (3 - 2 * atk);
  var tail = ph > 0.07 ? Math.exp(-(ph - 0.07) * 5.0) : 1;
  return atk * tail * Math.min(1.25, motionPreset().pulse);
}
function hash01(n){ n = Math.imul((n | 0) ^ 0x9e3779b9, 2654435761) >>> 0; n ^= n >>> 15; n = Math.imul(n, 2246822519) >>> 0; return (n >>> 0) / 4294967296; }
function applySceneCamera(local, dur){
  ctx.save();
  var mp = motionPreset();
  if (!mp.camera || mp.energy <= 0.001) return;
  var e = mp.energy;
  var push = easeInOut(Math.min(1, local / Math.max(0.6, dur * 0.9)));
  var settle = easeOut(pace(local / 0.55));
  var scale = (1.012 + 0.005 * e) + (0.016 + 0.011 * e) * push + (0.024 + 0.009 * e) * (1 - settle);
  scale *= 1 + 0.003 * e * beatPulse(NOW);
  // Global-time drift keeps velocity continuous across scene cuts while the
  // local-time push and settle give each scene its own deliberate arc.
  var dx = (Math.sin(NOW * 0.47 + (MUSIC_SEED % 11)) * 0.65 + Math.sin(NOW * 0.23 + (MUSIC_SEED % 5)) * 0.35) * 4.5 * e;
  var dy = (Math.cos(NOW * 0.39 + (MUSIC_SEED % 7)) * 0.65 + Math.sin(NOW * 0.19 + (MUSIC_SEED % 3)) * 0.35) * 3.5 * e;
  ctx.translate(CFG.W / 2 + dx, CFG.H / 2 + dy);
  ctx.scale(scale, scale);
  ctx.translate(-CFG.W / 2, -CFG.H / 2);
}
function restoreSceneCamera(){ ctx.restore(); }
function drawEntryFlash(theme, local){
  var e = energy();
  if (e <= 0.001) return;
  var fl = Math.max(0, 1 - local / 0.22);
  if (fl <= 0.01) return;
  ctx.save();
  ctx.globalAlpha = fl * fl * 0.085 * Math.min(1.3, e);
  ctx.fillStyle = theme.accent || '#ffffff';
  ctx.fillRect(0, 0, CFG.W, CFG.H);
  ctx.restore();
}
function drawIncomingTransition(activeIdx, local, kind, color){
  if (activeIdx <= 0 || !kind || kind === 'none') return;
  var d = 0.36;
  if (local >= d) return;
  var p = 1 - easeOut(pace(local / d));
  if (p > 0.002) drawTransitionOverlay(kind, p, color);
}
function fam(kind){ return kind === 'mono' ? (D.monoFont || '"Consolas", "Courier New", monospace') : kind === 'body' ? (D.bodyFont || '"Segoe UI", system-ui, sans-serif') : (D.displayFont || '"Segoe UI", system-ui, sans-serif'); }
function fontStr(size, weight, kind){ return (weight || 700) + ' ' + Math.max(8, Math.round(size)) + 'px ' + fam(kind); }
function upperCopy(s){ return D.uppercase ? String(s || '').toUpperCase() : String(s || ''); }
function setTracking(){ try { ctx.letterSpacing = D.displayTracking || '0px'; } catch(e) {} }
function resetTracking(){ try { ctx.letterSpacing = '0px'; } catch(e) {} }
function smallRadius(){ var cs = D.cardStyle || 'rounded'; return cs === 'sharp' || cs === 'brutal' ? 0 : cs === 'glass' ? 14 : cs === 'terminal' ? 4 : cs === 'editorial' ? 2 : 6; }
function cardRadius(){ var cs = D.cardStyle || 'rounded'; return cs === 'sharp' || cs === 'brutal' ? 0 : cs === 'glass' ? 22 : cs === 'paper' ? 10 : cs === 'editorial' ? 3 : cs === 'terminal' ? 6 : 14; }
function isDarkColor(hex){
  var c=String(hex||'').replace('#','');
  if(c.length===3)c=c[0]+c[0]+c[1]+c[1]+c[2]+c[2];
  if(c.length!==6)return true;
  var r=parseInt(c.slice(0,2),16),g=parseInt(c.slice(2,4),16),b=parseInt(c.slice(4,6),16);
  return (r*299+g*587+b*114)/1000 < 128;
}

function snapDur(d){
  if (!CFG.snapToBeat) return d;
  var step = (60 / Math.max(60, CFG.bpm || 120)) * 2;
  return Math.max(step, Math.ceil(Math.max(0.1, d) / step) * step);
}
let sceneDurations = CFG.scenes.map((s, idx) => (CFG.clips[idx] && CFG.clips[idx].duration) ? CFG.clips[idx].duration : est(s.text));
let sceneOffsets = [];
let total = 0;
function recomputeTimings(durs){
  sceneDurations = durs.map(snapDur);
  sceneOffsets = [];
  var acc = 0;
  for (var i=0; i<sceneDurations.length; i++){ sceneOffsets.push(acc); acc += sceneDurations[i]; }
  total = acc;
}
recomputeTimings(sceneDurations);
var NOW = 0;
var SCENE_LOCAL = 0;
var SCENE_DUR = 1;
var BEAT_SEC = 60 / Math.max(60, Number(CFG.bpm) || 120);
var MUSIC_SEED = Number(CFG.musicSeed) || 0;

const canvas = document.getElementById('c');
const ctx = canvas.getContext('2d');
let screenVid = null;
let logoImg = null;
let customVids = {};
let customImgs = {};
let grainPattern = null;
let grainReady = false;
function ensureGrain(){
  if (grainReady) return;
  grainReady = true;
  try {
    var c = document.createElement('canvas'); c.width = 192; c.height = 192;
    var g = c.getContext('2d');
    var img = g.createImageData(192, 192);
    var st = 0x51f15e;
    for (var i = 0; i < img.data.length; i += 4) {
      st = (Math.imul(st, 1664525) + 1013904223) >>> 0;
      var v = (st >>> 24) & 255;
      if (v < 10) { img.data[i] = img.data[i+1] = img.data[i+2] = 255; img.data[i+3] = 255; }
      else if (v > 246) { img.data[i] = img.data[i+1] = img.data[i+2] = 0; img.data[i+3] = 255; }
      else { img.data[i+3] = 0; }
    }
    g.putImageData(img, 0, 0);
    grainPattern = ctx.createPattern(c, 'repeat');
  } catch(e) { grainPattern = null; }
}
function drawAtmosphere(theme, strength){
  var W = CFG.W, H = CFG.H, k = strength === undefined ? 1 : strength;
  if (k <= 0) return;
  var dark = isDarkColor(theme.bg);
  var vigLevel = CFG.vignette === 'off' ? 0 : (CFG.vignette === 'strong' ? 1.4 : 1);
  var grainLevel = CFG.grain === 'off' ? 0 : (CFG.grain === 'strong' ? 2.1 : 1);
  if (grainLevel > 0) ensureGrain();
  ctx.save();
  if (vigLevel > 0) {
    var vg = ctx.createRadialGradient(W / 2, H * 0.46, Math.min(W, H) * 0.34, W / 2, H * 0.5, Math.hypot(W, H) * 0.62);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, dark ? 'rgba(0,0,0,' + (0.46 * vigLevel).toFixed(3) + ')' : 'rgba(24,18,10,' + (0.16 * vigLevel).toFixed(3) + ')');
    ctx.globalAlpha = k;
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, W, H);
  }
  var t = NOW;
  var e = energy();
  if (e > 0.001) {
    var lx = W * (0.14 + 0.72 * (0.5 + 0.5 * Math.sin(t * 0.17 + (MUSIC_SEED % 5))));
    var ly = H * (0.14 + 0.46 * (0.5 + 0.5 * Math.cos(t * 0.13 + (MUSIC_SEED % 3))));
    var lg = ctx.createRadialGradient(lx, ly, 0, lx, ly, Math.max(W, H) * 0.44);
    lg.addColorStop(0, theme.accent);
    lg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.globalAlpha = (0.06 + 0.035 * beatPulse(t)) * k * Math.min(1.2, e);
    ctx.fillStyle = lg;
    ctx.fillRect(0, 0, W, H);
  }
  if (grainPattern && grainLevel > 0) {
    var ox = Math.floor(hash01((MUSIC_SEED % 97) * 3 + 1) * 192);
    var oy = Math.floor(hash01((MUSIC_SEED % 89) * 7 + 5) * 192);
    ctx.globalAlpha = Math.min(0.22, (dark ? 0.05 : 0.036) * grainLevel) * k;
    ctx.translate(-ox, -oy);
    ctx.fillStyle = grainPattern;
    ctx.fillRect(0, 0, W + 192, H + 192);
  }
  ctx.restore();
}

function seedNum(s){
  var h = 2166136261;
  var str = String(s || 'vidsmith');
  for (var i=0;i<str.length;i++){ h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return Math.abs(h);
}

function drawProceduralArt(seed, theme){
  var n = seedNum(seed);
  var T = NOW;
  var a = ((n % 360) * Math.PI) / 180 + T * 0.12;
  var g = ctx.createLinearGradient(0, 0, CFG.W, CFG.H);
  g.addColorStop(0, theme.accent);
  g.addColorStop(0.52, theme.bg);
  g.addColorStop(1, theme.bg);
  ctx.save();
  ctx.globalAlpha = 0.52;
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, CFG.W, CFG.H);
  for (var i=0;i<4;i++){
    ctx.globalAlpha = 0.2 + 0.06 * Math.sin(T * 0.5 + i * 1.3);
    var cx = CFG.W * (0.15 + ((n >> (i * 3)) % 70) / 100) + Math.sin(T * (0.18 + i * 0.05) + i) * CFG.W * 0.06;
    var cy = CFG.H * (0.15 + ((n >> (i * 4 + 1)) % 70) / 100) + Math.cos(T * (0.15 + i * 0.04) + i) * CFG.H * 0.05;
    var rad = Math.max(CFG.W, CFG.H) * (0.16 + (i * 0.07)) * (1 + 0.05 * Math.sin(T * 0.4 + i));
    var rg = ctx.createRadialGradient(cx, cy, 0, cx, cy, rad);
    rg.addColorStop(0, i % 2 ? theme.accent : theme.muted);
    rg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = rg;
    ctx.beginPath();
    ctx.arc(cx, cy, rad, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 0.12;
  ctx.strokeStyle = theme.fg;
  ctx.lineWidth = Math.max(2, CFG.W * 0.002);
  for (var l=0;l<7;l++){
    var x = CFG.W * (0.1 + l * 0.14) + Math.cos(a + l) * CFG.W * 0.04;
    var sway = Math.sin(T * 0.7 + l * 0.8) * CFG.W * 0.008;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + Math.sin(a + l * 0.7) * CFG.W * 0.18 + sway, CFG.H);
    ctx.stroke();
  }
  ctx.restore();
}

function preloadMedia(){
  var jobs = [];
  if (CFG.logoDataUrl) {
    jobs.push(new Promise(function(resolve){
      var im = new Image();
      var timer = setTimeout(function(){ resolve(); }, 4000);
      im.onload = function(){ logoImg = im; clearTimeout(timer); resolve(); };
      im.onerror = function(){ clearTimeout(timer); resolve(); };
      im.src = CFG.logoDataUrl;
    }));
  }
  if (CFG.screenVideoUrl) {
    jobs.push(new Promise(function(resolve){
      var v = document.createElement('video');
      v.crossOrigin = 'anonymous';
      v.muted = true;
      v.playsInline = true;
      v.loop = false;
      v.src = CFG.screenVideoUrl;
      var timer = setTimeout(function(){ resolve(); }, 10000);
      v.onloadeddata = function(){
        screenVid = v;
        if (CFG.screenStartOffset > 0) {
          var seekDone = false;
          var sTimer = setTimeout(function(){ if (!seekDone) { seekDone = true; clearTimeout(timer); resolve(); } }, 2000);
          v.onseeked = function(){ if (!seekDone) { seekDone = true; clearTimeout(sTimer); clearTimeout(timer); resolve(); } };
          try { v.currentTime = CFG.screenStartOffset; } catch(e) { clearTimeout(sTimer); clearTimeout(timer); resolve(); }
        } else {
          clearTimeout(timer);
          resolve();
        }
      };
      v.onerror = function(){ clearTimeout(timer); resolve(); };
      v.load();
    }));
  }
  if (CFG.customClipUrls && typeof CFG.customClipUrls === 'object') {
    Object.keys(CFG.customClipUrls).forEach(function(key){
      var u = CFG.customClipUrls[key];
      if (!u) return;
      jobs.push(new Promise(function(resolve){
        var v = document.createElement('video');
        v.crossOrigin = 'anonymous';
        v.muted = true;
        v.playsInline = true;
        v.loop = true;
        v.src = u;
        var timer = setTimeout(function(){ resolve(); }, 10000);
        v.onloadeddata = function(){ customVids[key] = v; clearTimeout(timer); resolve(); };
        v.onerror = function(){ clearTimeout(timer); resolve(); };
        v.load();
      }));
    });
  }
  if (CFG.customImageUrls && typeof CFG.customImageUrls === 'object') {
    Object.keys(CFG.customImageUrls).forEach(function(key){
      var u = CFG.customImageUrls[key];
      if (!u) return;
      jobs.push(new Promise(function(resolve){
        var im = new Image();
        im.crossOrigin = 'anonymous';
        var timer = setTimeout(function(){ resolve(); }, 12000);
        im.onload = function(){ customImgs[key] = im; clearTimeout(timer); resolve(); };
        im.onerror = function(){ clearTimeout(timer); resolve(); };
        im.src = u;
      }));
    });
  }
  return Promise.all(jobs);
}
window.__preload = preloadMedia;

function decodeB64(actx, b64){
  var bin = atob(b64); var bytes = new Uint8Array(bin.length);
  for (var i=0;i<bin.length;i++) bytes[i] = bin.charCodeAt(i);
  return actx.decodeAudioData(bytes.buffer.slice(0));
}

function activeCueFor(sceneIdx, local, dur, text, maxWords){
  var cues = (CFG.clips[sceneIdx] && CFG.clips[sceneIdx].cues) ? CFG.clips[sceneIdx].cues : [];
  if (cues.length > 0) {
    var cue = cues.find(function(c){ return local >= c.start && local <= c.end; }) || cues[cues.length - 1];
    if (local < cues[0].start) cue = cues[0];
    var words = String(cue.text || '').split(/\\s+/).filter(Boolean);
    var cDur = Math.max(0.05, cue.end - cue.start);
    var rel = Math.max(0, Math.min(1, (local - cue.start) / cDur));
    var scaled = rel * Math.max(1, words.length);
    var wIdx = Math.min(Math.max(0, words.length - 1), Math.floor(scaled));
    var wPhase = Math.max(0, Math.min(1, scaled - Math.floor(scaled)));
    return { text: cue.text, wIdx: wIdx, wPhase: wPhase, age: Math.max(0, local - cue.start) };
  }
  var ch = chunks(text, maxWords);
  var per = dur / Math.max(1, ch.length);
  var cIdx = Math.min(ch.length - 1, Math.floor(local / per));
  var chunkText = String(ch[cIdx] || '');
  var cWords = chunkText.split(/\\s+/).filter(Boolean);
  var rel2 = Math.max(0, Math.min(1, (local - cIdx * per) / Math.max(0.05, per)));
  var scaled2 = rel2 * Math.max(1, cWords.length);
  var wIdx = Math.min(Math.max(0, cWords.length - 1), Math.floor(scaled2));
  var wPhase = Math.max(0, Math.min(1, scaled2 - Math.floor(scaled2)));
  return { text: chunkText, wIdx: wIdx, wPhase: wPhase, age: Math.max(0, local - cIdx * per) };
}

function layoutCaption(words, fontSize, weight, capKind, cs, maxW){
  ctx.font = fontStr(fontSize, weight, capKind);
  var spaceW = ctx.measureText(' ').width * 1.15;
  var padX = fontSize * (cs === 'boxed' ? 0.85 : 0.7);
  var maxTextW = Math.max(48, maxW - padX * 2);
  var widths = words.map(function(w){ return ctx.measureText(w).width; });
  var lines = [], cur = [], curW = 0;
  for (var i=0; i<words.length; i++){
    var w = widths[i];
    var add = cur.length ? spaceW + w : w;
    if (cur.length && curW + add > maxTextW) {
      lines.push({ items: cur, width: curW });
      cur = []; curW = 0; add = w;
    }
    cur.push({ word: words[i], width: w, idx: i });
    curW += add;
  }
  if (cur.length) lines.push({ items: cur, width: curW });
  return { fontSize: fontSize, spaceW: spaceW, padX: padX, lines: lines };
}

function drawCaption(chunkStr, activeWordIdx, theme, isLandscape, wordPhase, age){
  var cs = CFG.captionStyle || 'clean';
  if (!chunkStr || cs === 'off' || cs === 'none') return;
  var words = chunkStr.split(/\\s+/).filter(Boolean);
  if (!words.length) return;
  var capKind = (cs === 'bold' || cs === 'boxed') ? 'display' : 'body';
  var baseSize = Math.round(isLandscape ? CFG.H * 0.038 : CFG.W * 0.052);
  var weight = cs === 'bold' ? Math.max(700, Number(D.displayWeight) || 800)
    : cs === 'boxed' ? Math.max(700, Number(D.displayWeight) || 700)
      : 600;
  ctx.save();
  resetTracking();
  var maxW = CFG.W * 0.92;
  var fontSize = baseSize;
  var layout = null;
  for (var attempt = 0; attempt < 16; attempt++) {
    layout = layoutCaption(words, fontSize, weight, capKind, cs, maxW);
    if (layout.lines.length <= 2 || fontSize <= 13) break;
    fontSize = Math.max(12, Math.floor(fontSize * 0.9));
  }
  var spaceW = layout.spaceW, padX = layout.padX, lines = layout.lines;
  var widest = 0;
  for (var li=0; li<lines.length; li++) widest = Math.max(widest, lines[li].width);
  var boxW = Math.min(CFG.W * 0.96, widest + padX * 2);
  var lineH = fontSize * 1.24;
  var padY = fontSize * 0.42;
  var boxH = padY * 2 + lineH * lines.length;
  var bottomGap = isLandscape ? CFG.H * 0.075 : CFG.H * 0.10;
  var boxTop = CFG.H - bottomGap - boxH;
  var boxX = CFG.W / 2 - boxW / 2;
  var rad = (D.cardStyle === 'brutal' || D.cardStyle === 'sharp') ? 0 : (D.cardStyle === 'editorial' ? 3 : (cs === 'minimal' ? 4 : 10));
  var accentInk = isDarkColor(theme.accent) ? '#ffffff' : '#0b0b0c';
  var wp = (wordPhase === undefined || wordPhase === null) ? 0.4 : Math.max(0, Math.min(1, wordPhase));
  var ageSec = (age === undefined || age === null) ? 1 : Math.max(0, age);
  var boxIn = easeOut(pace(ageSec / 0.24));
  var slideY = (1 - boxIn) * Math.min(16, fontSize * 0.36);
  var boxAlpha = Math.max(0, Math.min(1, boxIn * 1.25));
  ctx.globalAlpha = boxAlpha;

  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.38)';
  ctx.shadowBlur = 22;
  ctx.shadowOffsetY = 8;
  if (cs === 'clean') {
    ctx.fillStyle = 'rgba(15, 15, 18, 0.80)';
    rr(ctx, boxX, boxTop + slideY, boxW, boxH, rad); ctx.fill();
  } else if (cs === 'minimal') {
    ctx.fillStyle = 'rgba(15, 15, 18, 0.64)';
    rr(ctx, boxX, boxTop + slideY, boxW, boxH, rad); ctx.fill();
  } else if (cs === 'boxed') {
    ctx.fillStyle = theme.accent;
    rr(ctx, boxX, boxTop + slideY, boxW, boxH, rad); ctx.fill();
  } else if (cs === 'neon') {
    ctx.fillStyle = 'rgba(10, 10, 14, 0.86)';
    rr(ctx, boxX, boxTop + slideY, boxW, boxH, rad); ctx.fill();
  } else {
    ctx.fillStyle = 'rgba(14, 14, 18, 0.90)';
    rr(ctx, boxX, boxTop + slideY, boxW, boxH, rad); ctx.fill();
  }
  ctx.restore();
  if (cs === 'clean' || cs === 'minimal' || cs === 'neon') {
    ctx.save();
    ctx.strokeStyle = theme.accent;
    ctx.globalAlpha = boxAlpha * 0.55;
    ctx.lineWidth = 1.5;
    rr(ctx, boxX + 0.75, boxTop + slideY + 0.75, boxW - 1.5, boxH - 1.5, rad);
    ctx.stroke();
    ctx.restore();
  }
  if (cs === 'neon') {
    ctx.save();
    ctx.shadowColor = theme.accent;
    ctx.shadowBlur = 16 + 8 * beatPulse(NOW);
    ctx.strokeStyle = theme.accent;
    ctx.globalAlpha = boxAlpha * 0.85;
    ctx.lineWidth = 1.5;
    rr(ctx, boxX + 0.75, boxTop + slideY + 0.75, boxW - 1.5, boxH - 1.5, rad);
    ctx.stroke();
    ctx.restore();
  }
  if (cs === 'boxed' && D.cardStyle === 'brutal') {
    ctx.save();
    ctx.strokeStyle = theme.fg; ctx.lineWidth = 3;
    rr(ctx, boxX, boxTop + slideY, boxW, boxH, rad); ctx.stroke();
    ctx.restore();
  }

  ctx.font = fontStr(fontSize, weight, capKind);
  ctx.textAlign = 'left';
  var popScale = 1 + 0.085 * Math.pow(1 - wp, 2.4);
  var bounceY = -Math.sin(Math.min(1, wp * 1.7) * Math.PI) * fontSize * 0.07;
  for (var l=0; l<lines.length; l++) {
    var items = lines[l].items;
    var baseY = boxTop + slideY + padY + fontSize * 0.96 + lineH * l;
    var x = CFG.W / 2 - lines[l].width / 2;
    for (var i=0; i<items.length; i++) {
      var it = items[i];
      var isActive = (it.idx === activeWordIdx);
      if (isActive) {
        ctx.save();
        ctx.translate(x + it.width / 2, baseY + bounceY);
        ctx.scale(popScale, popScale);
        var wx = -it.width / 2;
        if (cs === 'bold') {
          ctx.fillStyle = theme.accent;
          rr(ctx, wx - 6, -fontSize * 0.88, it.width + 12, fontSize * 1.14, 6);
          ctx.fill();
          ctx.fillStyle = accentInk;
        } else if (cs === 'boxed') {
          ctx.fillStyle = accentInk;
          rr(ctx, wx - 6, -fontSize * 0.88, it.width + 12, fontSize * 1.14, 5);
          ctx.fill();
          ctx.fillStyle = theme.accent;
        } else if (cs === 'clean') {
          ctx.fillStyle = '#ffffff';
        } else if (cs === 'neon') {
          ctx.fillStyle = '#ffffff';
          ctx.shadowColor = theme.accent;
          ctx.shadowBlur = 14;
        } else if (cs === 'minimal') {
          ctx.fillStyle = theme.accent;
        } else {
          ctx.fillStyle = '#f4f4f5';
        }
        ctx.fillText(it.word, wx, 0);
        if (cs === 'clean' || cs === 'minimal' || cs === 'neon') {
          ctx.shadowBlur = 0;
          ctx.fillStyle = cs === 'clean' ? theme.accent : '#ffffff';
          var uW = it.width * (0.4 + 0.6 * easeOut(Math.min(1, wp * 3.2)));
          ctx.globalAlpha = boxAlpha * 0.9;
          ctx.fillRect(-uW / 2, fontSize * 0.26, uW, Math.max(2.5, fontSize * 0.075));
        }
        ctx.restore();
        x += it.width + spaceW;
        continue;
      }
      if (cs === 'boxed') {
        ctx.fillStyle = accentInk;
      } else if (cs === 'neon') {
        ctx.fillStyle = 'rgba(255,255,255,0.78)';
      } else if (cs === 'minimal') {
        ctx.fillStyle = 'rgba(255,255,255,0.82)';
      } else {
        ctx.fillStyle = cs === 'clean' ? 'rgba(255,255,255,0.74)' : '#f4f4f5';
      }
      ctx.fillText(it.word, x, baseY);
      x += it.width + spaceW;
    }
  }
  ctx.restore();
}

function seededRandom(seed){
  var n = (seed || 0) >>> 0;
  return function(){ n = (Math.imul(n, 1664525) + 1013904223) >>> 0; return n / 4294967296; };
}

function drawBackdropStyle(theme){
  var bg = CFG.background || 'solid';
  if (bg === 'none' || theme.id === 'none') {
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, CFG.W, CFG.H);
    return;
  }
  ctx.fillStyle = theme.bg;
  ctx.fillRect(0, 0, CFG.W, CFG.H);
  var dark = isDarkColor(theme.bg);
  var seed = CFG.musicSeed || 0;
  var rnd = seededRandom(seed ^ 0x45d9f3b);

  var T = NOW, W = CFG.W, H = CFG.H, E = energy(), pulse = beatPulse(T);
  if (bg === 'subtle-gradient') {
    var g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, theme.bg);
    g.addColorStop(1, dark ? '#09090b' : '#eae7df');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    var hx = W * (0.5 + 0.28 * Math.sin(T * 0.23 + (seed % 5)));
    var hy = H * (0.42 + 0.24 * Math.cos(T * 0.19 + (seed % 3)));
    var hg = ctx.createRadialGradient(hx, hy, 0, hx, hy, Math.max(W, H) * 0.62);
    hg.addColorStop(0, theme.accent);
    hg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.save();
    ctx.globalAlpha = 0.10 + 0.045 * pulse;
    ctx.fillStyle = hg;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
    return;
  }

  if (bg === 'grid') {
    ctx.save();
    ctx.strokeStyle = dark ? 'rgba(255,255,255,0.045)' : 'rgba(0,0,0,0.055)';
    ctx.lineWidth = 1;
    var step = Math.max(48, Math.round(W * 0.05));
    var gox = (T * 10 * E) % step, goy = (T * 6 * E) % step;
    for (var gx=-step+gox; gx<W+step; gx+=step){ ctx.beginPath(); ctx.moveTo(gx,0); ctx.lineTo(gx,H); ctx.stroke(); }
    for (var gy=-step+goy; gy<H+step; gy+=step){ ctx.beginPath(); ctx.moveTo(0,gy); ctx.lineTo(W,gy); ctx.stroke(); }
    var gsy = ((T * 0.22) % 1) * (H + 140) - 70;
    var gsg = ctx.createLinearGradient(0, gsy - 70, 0, gsy + 70);
    gsg.addColorStop(0, 'rgba(0,0,0,0)');
    gsg.addColorStop(0.5, theme.accent);
    gsg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.globalAlpha = 0.09 + 0.05 * E;
    ctx.fillStyle = gsg;
    ctx.fillRect(0, gsy - 70, W, 140);
    ctx.restore();
    return;
  }

  if (bg === 'paper') {
    ctx.save();
    ctx.fillStyle = theme.fg;
    for (var i = 0; i < 260; i++) {
      var px = rnd() * W, py = rnd() * H;
      ctx.globalAlpha = 0.025 + rnd() * 0.045;
      ctx.fillRect(px, py, 1 + rnd() * 2, 1 + rnd() * 2);
    }
    ctx.globalAlpha = 1;
    ctx.strokeStyle = dark ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.06)';
    ctx.lineWidth = 1;
    var fy = Math.round(H * 0.055);
    ctx.beginPath(); ctx.moveTo(0, fy); ctx.lineTo(W, fy); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, H - fy); ctx.lineTo(W, H - fy); ctx.stroke();
    var wpx = ((T * 0.07) % 1) * (W * 1.7) - W * 0.35;
    var wg = ctx.createLinearGradient(wpx - 220, 0, wpx + 220, H * 0.6);
    wg.addColorStop(0, 'rgba(0,0,0,0)');
    wg.addColorStop(0.5, dark ? 'rgba(255,255,255,0.055)' : 'rgba(255,255,255,0.32)');
    wg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = wg;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
    return;
  }

  if (bg === 'stripes') {
    ctx.save();
    var sw = Math.max(26, W * 0.022);
    var sdrift = (T * 18 * E) % (sw * 2);
    ctx.strokeStyle = theme.fg;
    ctx.globalAlpha = 0.11;
    ctx.lineWidth = Math.max(6, sw * 0.28);
    for (var sx = -H - sw * 2 + sdrift; sx < W + H + sw * 2; sx += sw * 2) {
      ctx.beginPath(); ctx.moveTo(sx, 0); ctx.lineTo(sx + H * 0.55, H); ctx.stroke();
    }
    ctx.globalAlpha = 0.16;
    ctx.strokeStyle = theme.accent;
    ctx.lineWidth = Math.max(14, sw * 0.62);
    var ax = ((T * 38 * E) % (W + H * 0.7)) - H * 0.35;
    ctx.beginPath(); ctx.moveTo(ax, 0); ctx.lineTo(ax + H * 0.55, H); ctx.stroke();
    var ax2 = ax - (W + H * 0.7) * 0.5;
    ctx.globalAlpha = 0.1;
    ctx.beginPath(); ctx.moveTo(ax2, 0); ctx.lineTo(ax2 + H * 0.55, H); ctx.stroke();
    ctx.restore();
    return;
  }

  if (bg === 'dots') {
    ctx.save();
    ctx.fillStyle = theme.fg;
    var spacing = Math.max(22, Math.round(W * 0.026));
    var dox = (T * 7 * E) % spacing, doy = (T * 4 * E) % spacing;
    var drow = 0;
    for (var dy = -spacing + doy; dy < H + spacing; dy += spacing, drow++) {
      ctx.globalAlpha = 0.11 + 0.055 * (0.5 + 0.5 * Math.sin(T * 1.35 + drow * 0.55));
      for (var dx = -spacing + dox; dx < W + spacing; dx += spacing) {
        ctx.beginPath(); ctx.arc(dx, dy, spacing * 0.075, 0, Math.PI * 2); ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
    ctx.restore();
    return;
  }

  if (bg === 'scanlines') {
    ctx.save();
    ctx.fillStyle = theme.fg;
    ctx.globalAlpha = dark ? 0.045 : 0.06;
    for (var sy = 0; sy < H; sy += 4) ctx.fillRect(0, sy, W, 1);
    var rollY = ((T * 0.3) % 1) * (H + 220) - 110;
    var rlg = ctx.createLinearGradient(0, rollY - 100, 0, rollY + 100);
    rlg.addColorStop(0, 'rgba(0,0,0,0)');
    rlg.addColorStop(0.5, theme.accent);
    rlg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.globalAlpha = 0.06 + 0.035 * pulse;
    ctx.fillStyle = rlg;
    ctx.fillRect(0, rollY - 100, W, 200);
    ctx.globalAlpha = 1;
    var sg = ctx.createLinearGradient(0, 0, 0, H);
    sg.addColorStop(0, 'rgba(0,0,0,0.28)');
    sg.addColorStop(0.5, 'rgba(0,0,0,0)');
    sg.addColorStop(1, 'rgba(0,0,0,0.32)');
    ctx.fillStyle = sg;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
    return;
  }

  if (bg === 'blueprint') {
    ctx.save();
    var fine = Math.max(26, Math.round(W * 0.025));
    var bpx = (T * 5 * E) % fine, bpy = (T * 5 * E) % fine;
    ctx.strokeStyle = theme.fg;
    ctx.globalAlpha = 0.06;
    ctx.lineWidth = 1;
    for (var bx = -fine + bpx; bx < W + fine; bx += fine) { ctx.beginPath(); ctx.moveTo(bx, 0); ctx.lineTo(bx, H); ctx.stroke(); }
    for (var by = -fine + bpy; by < H + fine; by += fine) { ctx.beginPath(); ctx.moveTo(0, by); ctx.lineTo(W, by); ctx.stroke(); }
    ctx.globalAlpha = 0.13;
    for (var mx = -fine * 4 + (bpx * 4) % (fine * 4); mx < W + fine * 4; mx += fine * 4) { ctx.beginPath(); ctx.moveTo(mx, 0); ctx.lineTo(mx, H); ctx.stroke(); }
    for (var my = -fine * 4 + (bpy * 4) % (fine * 4); my < H + fine * 4; my += fine * 4) { ctx.beginPath(); ctx.moveTo(0, my); ctx.lineTo(W, my); ctx.stroke(); }
    var swy = ((T * 0.16) % 1) * H;
    ctx.globalAlpha = 0.14 + 0.05 * E;
    ctx.strokeStyle = theme.accent;
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(0, swy); ctx.lineTo(W, swy); ctx.stroke();
    ctx.globalAlpha = 0.55;
    ctx.strokeStyle = theme.accent;
    ctx.lineWidth = 1.5;
    var inset = Math.round(Math.min(W, H) * 0.035);
    ctx.strokeRect(inset, inset, W - inset * 2, H - inset * 2);
    var tick = 16;
    ctx.beginPath();
    ctx.moveTo(inset, inset + tick); ctx.lineTo(inset, inset); ctx.lineTo(inset + tick, inset);
    ctx.moveTo(W - inset, H - inset - tick); ctx.lineTo(W - inset, H - inset); ctx.lineTo(W - inset - tick, H - inset);
    ctx.stroke();
    ctx.restore();
    return;
  }

  if (bg === 'gradient-mesh') {
    ctx.save();
    var blobs = [
      { c: theme.accent, x: 0.16 + rnd() * 0.22, y: 0.16 + rnd() * 0.22, r: 0.62, a: 0.34, sp: 0.31, ph: 0.4, amp: 0.10 },
      { c: theme.muted, x: 0.7 + rnd() * 0.18, y: 0.68 + rnd() * 0.18, r: 0.68, a: 0.24, sp: 0.24, ph: 2.1, amp: 0.12 },
      { c: theme.fg, x: 0.5 + rnd() * 0.15, y: 0.08 + rnd() * 0.1, r: 0.45, a: 0.08, sp: 0.19, ph: 4.2, amp: 0.08 },
    ];
    for (var bi = 0; bi < blobs.length; bi++) {
      var b = blobs[bi];
      var cx = W * (b.x + Math.cos(T * b.sp + b.ph) * b.amp);
      var cy = H * (b.y + Math.sin(T * b.sp * 0.8 + b.ph) * b.amp);
      var rad = Math.max(W, H) * b.r * (1 + 0.07 * Math.sin(T * 0.5 + b.ph));
      var rg = ctx.createRadialGradient(cx, cy, 0, cx, cy, rad);
      ctx.globalAlpha = b.a * (0.85 + 0.15 * pulse + 0.08 * Math.sin(T * 0.7 + bi));
      rg.addColorStop(0, b.c);
      rg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = rg;
      ctx.fillRect(0, 0, W, H);
    }
    ctx.restore();
    return;
  }

  if (bg === 'vignette') {
    ctx.save();
    var ag = ctx.createRadialGradient(W / 2, H * 0.46, 0, W / 2, H * 0.46, Math.min(W, H) * 0.62);
    ag.addColorStop(0, theme.accent);
    ag.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.globalAlpha = 0.10 + 0.05 * pulse;
    ctx.fillStyle = ag;
    ctx.fillRect(0, 0, W, H);
    ctx.globalAlpha = 1;
    var vg = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.18, W / 2, H / 2, Math.hypot(W, H) * 0.62);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, dark ? 'rgba(0,0,0,0.62)' : 'rgba(0,0,0,0.2)');
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = theme.accent;
    ctx.globalAlpha = 0.28 + 0.14 * pulse;
    ctx.lineWidth = 1;
    var vi = Math.round(Math.min(W, H) * 0.04);
    ctx.strokeRect(vi, vi, W - vi * 2, H - vi * 2);
    ctx.restore();
    return;
  }

  if (bg === 'sunburst') {
    ctx.save();
    var ox = rnd() > 0.5 ? W : 0;
    var oy = H;
    var rays = 28;
    var maxR = Math.hypot(W, H) * 1.15;
    var spin = T * 0.13 * E;
    for (var ri = 0; ri < rays; ri++) {
      var a0 = (ri / rays) * Math.PI * 2 + 0.08 + spin;
      var a1 = a0 + (Math.PI / rays) * 0.92;
      ctx.fillStyle = ri % 3 === 0 ? theme.accent : theme.fg;
      ctx.globalAlpha = (ri % 3 === 0 ? 0.10 : 0.05) * (0.85 + 0.25 * Math.sin(T * 0.9 + ri));
      ctx.beginPath();
      ctx.moveTo(ox, oy);
      ctx.arc(ox, oy, maxR, a0, a1);
      ctx.closePath();
      ctx.fill();
    }
    var cg = ctx.createRadialGradient(ox, oy, 0, ox, oy, maxR * 0.5);
    cg.addColorStop(0, theme.accent);
    cg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.globalAlpha = 0.10 + 0.06 * pulse;
    ctx.fillStyle = cg;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
    return;
  }

  if (bg === 'blocks') {
    ctx.save();
    var cols = [theme.accent, theme.muted, theme.fg];
    var bxDrift = Math.sin(T * 0.35) * W * 0.05;
    var byDrift = Math.cos(T * 0.28) * H * 0.04;
    for (var qi = 0; qi < 3; qi++) {
      var bw = W * (0.16 + rnd() * 0.16);
      var bh = H * (0.14 + rnd() * 0.22);
      var qx = rnd() > 0.5 ? W - bw - W * 0.03 : W * 0.03;
      var qy = qi === 2 ? H - bh - H * 0.05 : H * 0.04 + rnd() * H * 0.16;
      qx += bxDrift * (qi % 2 ? -1 : 1);
      qy += byDrift * (qi === 1 ? 1 : -1);
      ctx.globalAlpha = (qi === 0 ? 0.17 : 0.09) * (0.85 + 0.25 * pulse);
      ctx.fillStyle = cols[qi];
      ctx.fillRect(qx, qy, bw, bh);
    }
    ctx.globalAlpha = 1;
    ctx.restore();
    return;
  }

  // solid/default: drifting accent aura so the frame is never dead-flat
  var sx2 = W * (0.5 + 0.32 * Math.sin(T * 0.21 + (seed % 9)));
  var sy2 = H * (0.45 + 0.25 * Math.cos(T * 0.17 + (seed % 4)));
  var sg2 = ctx.createRadialGradient(sx2, sy2, 0, sx2, sy2, Math.max(W, H) * 0.7);
  sg2.addColorStop(0, theme.accent);
  sg2.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.save();
  ctx.globalAlpha = (dark ? 0.11 : 0.075) + 0.03 * pulse;
  ctx.fillStyle = sg2;
  ctx.fillRect(0, 0, W, H);
  ctx.restore();
}

function drawParticles(theme){
  if (CFG.particles === false) return;
  var e = energy();
  if (e <= 0.001) return;
  if ((CFG.background || 'solid') === 'none' || theme.id === 'none') return;
  var W = CFG.W, H = CFG.H, T = NOW;
  var dark = isDarkColor(theme.bg);
  var n = Math.max(8, Math.round(14 * Math.min(1.7, e)));
  ctx.save();
  for (var i = 0; i < n; i++) {
    var hx = hash01(i * 17 + 3 + (MUSIC_SEED % 31));
    var hy = hash01(i * 29 + 7 + (MUSIC_SEED % 23));
    var sp = 0.012 + hash01(i * 11 + 1) * 0.022;
    var r = (1.4 + hash01(i * 13 + 5) * 3.2) * (Math.min(W, H) / 1080);
    var x = ((((hx + T * sp * (i % 2 ? 1 : -1)) % 1) + 1) % 1) * W + Math.sin(T * 0.32 + i * 1.7) * 7;
    var y = ((((hy - T * sp * 1.35) % 1) + 1) % 1) * H + Math.cos(T * 0.27 + i * 1.1) * 5;
    var tw = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(T * (0.6 + hash01(i * 7 + 2) * 0.9) + i));
    ctx.globalAlpha = (dark ? 0.16 : 0.1) * tw * Math.min(1.5, e);
    ctx.fillStyle = i % 3 === 0 ? theme.accent : (theme.fg || '#ffffff');
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawBackdrop(theme){
  drawBackdropStyle(theme);
  drawParticles(theme);
}

function drawWatermark(theme){
  var text = String(CFG.watermark || '').trim();
  if (!text) return;
  var size = Math.max(12, Math.round(Math.min(CFG.W, CFG.H) * 0.017));
  ctx.save();
  resetTracking();
  ctx.font = fontStr(size, 700, 'body');
  var padX = Math.round(size * 0.85), padY = Math.round(size * 0.55);
  var tw = ctx.measureText(text).width;
  var w = tw + padX * 2, h = size + padY * 2;
  var x = CFG.W - w - Math.round(CFG.W * 0.032);
  var y = Math.round(CFG.H * 0.032);
  if (CFG.frame === 'cinema' || CFG.frame === 'print') y = Math.round(CFG.H * 0.082);
  if (CFG.frame === 'brutal') y = Math.round(CFG.H * 0.045);
  ctx.globalAlpha = 0.84;
  ctx.fillStyle = 'rgba(12,12,15,0.62)';
  rr(ctx, x, y, w, h, h / 2);
  ctx.fill();
  ctx.strokeStyle = theme.accent || '#ffffff';
  ctx.globalAlpha = 0.55;
  ctx.lineWidth = 1;
  rr(ctx, x + 0.5, y + 0.5, w - 1, h - 1, h / 2);
  ctx.stroke();
  ctx.globalAlpha = 0.95;
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'left';
  ctx.fillText(text, x + padX, y + padY + size * 0.82);
  ctx.restore();
}

function drawCursor(cx, cy, clickProgress, accent){
  ctx.save();
  ctx.translate(cx, cy);
  if (clickProgress > 0 && clickProgress < 1) {
    ctx.strokeStyle = accent;
    ctx.globalAlpha = (1 - clickProgress) * 0.85;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(0, 0, 8 + clickProgress * 24, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = (1 - clickProgress) * 0.45;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(0, 0, 4 + clickProgress * 38, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }
  ctx.shadowColor = 'rgba(0,0,0,0.45)';
  ctx.shadowBlur = 6;
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#111116';
  ctx.lineWidth = 1.75;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(0, 20);
  ctx.lineTo(5.5, 15.5);
  ctx.lineTo(10, 23.5);
  ctx.lineTo(13, 22);
  ctx.lineTo(8.5, 14);
  ctx.lineTo(15.5, 14);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function computeCameraAndCursor(screenElapsed, shotKind){
  var zoom = 1.0, fx = 0.5, fy = 0.5;
  var curX = 0.5, curY = 0.5, clickProg = -1, spot = null;
  var evs = CFG.events || [];
  var allowFocusZoom = shotKind !== 'full-bleed-ui';
  var lastEv = null;
  for (var j=0; j<evs.length; j++){
    if (evs[j].time <= screenElapsed) lastEv = evs[j];
    else break;
  }
  if (lastEv) { curX = lastEv.nx; curY = lastEv.ny; }
  for (var i=0; i<evs.length; i++){
    var e = evs[i];
    var dt = screenElapsed - e.time;
    if (dt >= -0.65 && dt <= 2.2) {
      var prev = i > 0 ? evs[i - 1] : { nx: 0.5, ny: 0.5 };
      var glide = easeInOut(Math.min(1, Math.max(0, (dt + 0.65) / 0.65)));
      curX = prev.nx + (e.nx - prev.nx) * glide;
      curY = prev.ny + (e.ny - prev.ny) * glide;
      if (e.kind === 'click' && dt >= 0 && dt <= 0.45) clickProg = dt / 0.45;
      if (allowFocusZoom && e.kind === 'focus' && e.nw && e.nh && dt >= 0 && dt <= 2.0) {
        var sa = Math.min(1, dt * 4) * (dt > 1.6 ? (2.0 - dt) / 0.4 : 1);
        spot = { nx: e.nx, ny: e.ny, nw: e.nw, nh: e.nh, alpha: Math.max(0, sa) };
      }
      if (allowFocusZoom) {
        var zIn = dt < 0 ? easeInOut((dt + 0.45) / 0.45) : (dt < 1.45 ? 1 : 1 - easeInOut((dt - 1.45) / 0.75));
        var zAmt = Math.max(0, Math.min(1, zIn));
        if (zAmt > 0.01) {
          var boxSize = Math.max(e.nw || 0.25, e.nh || 0.25);
          var targetBoost = boxSize < 0.18 ? 0.24 : (boxSize < 0.4 ? 0.18 : 0.12);
          zoom = 1 + targetBoost * zAmt;
          var safeFx = Math.max(0.28, Math.min(0.72, e.nx));
          var safeFy = Math.max(0.24, Math.min(0.76, e.ny));
          fx = 0.5 + (safeFx - 0.5) * zAmt;
          fy = 0.5 + (safeFy - 0.5) * zAmt;
        }
      }
      break;
    }
  }
  return { zoom, fx, fy, curX, curY, clickProg, spot, hasEvents: evs.length > 0 };
}

function drawSpotlight(winX, winY, winW, winH, ox, oy, vw, vh, spot, accent){
  if (!spot || spot.alpha <= 0.02) return;
  var pad = 10;
  var sw = Math.min(vw, spot.nw * vw + pad * 2);
  var sh = Math.min(vh, spot.nh * vh + pad * 2);
  var sx = winX + ox + vw * spot.nx - sw / 2;
  var sy = winY + oy + vh * spot.ny - sh / 2;
  ctx.save();
  ctx.fillStyle = 'rgba(0,0,0,' + (0.38 * spot.alpha).toFixed(3) + ')';
  ctx.beginPath();
  ctx.rect(winX, winY, winW, winH);
  rrPath(ctx, sx, sy, sw, sh, 8);
  ctx.fill('evenodd');
  ctx.strokeStyle = accent;
  ctx.globalAlpha = spot.alpha;
  ctx.lineWidth = 2.5;
  rr(ctx, sx, sy, sw, sh, 8);
  ctx.stroke();
  ctx.restore();
}

function drawTitleDecoration(kind, padX, y, fullW, center, theme, titleSize){
  var accent = theme.accent, fg = theme.fg;
  ctx.save();
  if (kind === 'bars') {
    var bw = 72, bx = center ? CFG.W / 2 - 58 : padX;
    ctx.fillStyle = accent; ctx.fillRect(bx, y - 10, bw, 12);
    ctx.fillStyle = fg; ctx.globalAlpha = 0.85;
    ctx.fillRect(bx + bw + 8, y - 10, 16, 12);
    ctx.fillRect(bx + bw + 30, y - 10, 8, 12);
  } else if (kind === 'corner') {
    ctx.strokeStyle = accent; ctx.lineWidth = 3;
    var s = 28;
    var positions = center ? [[CFG.W / 2 - 70, y - 26], [CFG.W / 2 + 42, y + 4]] : [[padX, y - 26], [padX + fullW - s, y - 26]];
    positions.forEach(function(p, pi){
      ctx.beginPath();
      if (center && pi === 1) { ctx.moveTo(p[0], p[1] + s); ctx.lineTo(p[0] + s, p[1] + s); ctx.lineTo(p[0] + s, p[1]); }
      else { ctx.moveTo(p[0], p[1] + s); ctx.lineTo(p[0], p[1]); ctx.lineTo(p[0] + s, p[1]); }
      ctx.stroke();
    });
  } else if (kind === 'ticker') {
    ctx.strokeStyle = fg; ctx.globalAlpha = 0.35; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(0, y - 26); ctx.lineTo(CFG.W, y - 26); ctx.stroke();
    ctx.globalAlpha = 1; ctx.fillStyle = accent;
    ctx.fillRect(center ? CFG.W / 2 - 24 : padX, y - 12, 48, 6);
  } else if (kind === 'sun') {
    var cx = center ? CFG.W / 2 : padX + 40, cy = y + 8;
    ctx.fillStyle = accent; ctx.globalAlpha = 0.2;
    ctx.beginPath(); ctx.arc(cx, cy, titleSize * 1.05, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 1;
    ctx.fillStyle = accent; ctx.fillRect(center ? CFG.W / 2 - 24 : padX, y, 48, 4);
  } else if (kind === 'dots') {
    var dx = center ? CFG.W / 2 - 52 : padX;
    ctx.fillStyle = accent;
    for (var di = 0; di < 5; di++) { ctx.beginPath(); ctx.arc(dx + di * 26, y, di === 0 ? 7 : 4.5, 0, Math.PI * 2); ctx.fill(); }
  } else if (kind === 'rule') {
    ctx.fillStyle = accent;
    ctx.fillRect(center ? CFG.W / 2 - 24 : padX, y, 48, 4);
  }
  ctx.restore();
}

function drawTitleCard(active, isOutro, local, theme, isLand){
  var anim = easeOut(pace(local * 2.4));
  var drift = 1 + 0.022 * Math.min(1, local / 5);
  ctx.save();
  ctx.globalAlpha = anim;
  ctx.translate(CFG.W / 2, CFG.H / 2);
  ctx.scale(drift, drift);
  ctx.translate(-CFG.W / 2, -CFG.H / 2);
  var padX = isLand ? CFG.W * 0.11 : CFG.W * 0.09;
  var maxW = CFG.W - padX * 2;
  var scale = isLand ? (CFG.W / 1280) : (CFG.W / 720);
  var titleSize = Math.round((isLand ? 52 : 56) * scale);
  if (isLand && CFG.W >= 1920) titleSize = Math.max(72, titleSize);
  var bodySize = Math.round((isLand ? 24 : 28) * scale);
  if (isLand && CFG.W >= 1920) bodySize = Math.max(32, bodySize);
  var isRawBlack = (CFG.background === 'none' || theme.id === 'none');
  var fgColor = (isRawBlack && isDarkColor(theme.fg)) ? '#ffffff' : theme.fg;
  var mutedColor = (isRawBlack && isDarkColor(theme.fg)) ? '#a1a1aa' : theme.muted;
  var alignCenter = D.titleAlign === 'center';
  var anchorX = alignCenter ? CFG.W / 2 : padX;

  var mainCopy = upperCopy(isOutro ? active.text : (active.onScreenText || active.headline || CFG.idea || active.text));
  setTracking();
  var titleFit = fitLines(ctx, mainCopy, maxW, {
    size: titleSize, minSize: Math.max(18, Math.round(titleSize * 0.42)), maxLines: 4,
    maxH: CFG.H * 0.56, weight: D.displayWeight || 700, kind: 'display', lineHeight: 1.18,
  });
  titleSize = titleFit.size;
  var titleLines = titleFit.lines;

  resetTracking();
  var subCopy = !isOutro ? active.text : (CFG.appUrl || '');
  var subSize = bodySize;
  var subLines = [];
  if (subCopy) {
    var subFit = fitLines(ctx, subCopy, maxW * 0.88, {
      size: bodySize, minSize: 14, maxLines: 3, maxH: CFG.H * 0.2,
      weight: D.bodyWeight || 500, kind: 'body', lineHeight: 1.4,
    });
    subSize = subFit.size;
    subLines = subFit.lines;
  }

  var lineLead = Math.round(subSize * 1.4);
  var totalTextH = titleLines.length * titleSize * 1.18 + (subLines.length ? 32 * scale + subLines.length * lineLead : 0);
  var startY = (CFG.H - totalTextH) / 2 + titleSize * 0.38;

  if (logoImg) {
    var natW = logoImg.naturalWidth || logoImg.width || 48;
    var natH = logoImg.naturalHeight || logoImg.height || 48;
    var logoH = Math.round(44 * scale);
    var logoW = Math.min(Math.round(260 * scale), Math.round(logoH * (natW / Math.max(1, natH))));
    var logoX = alignCenter ? CFG.W / 2 - logoW / 2 : padX;
    var logoY = startY - titleSize - logoH - Math.round(26 * scale);
    ctx.save();
    rr(ctx, logoX, logoY, logoW, logoH, smallRadius() || 4);
    ctx.clip();
    ctx.drawImage(logoImg, logoX, logoY, logoW, logoH);
    ctx.restore();
  } else {
    drawTitleDecoration(D.decoration || 'rule', padX, startY - titleSize - 20, maxW, alignCenter, theme, titleSize);
  }

  ctx.textAlign = alignCenter ? 'center' : 'left';
  ctx.fillStyle = fgColor;
  setTracking();
  ctx.font = fontStr(titleSize, D.displayWeight || 700, 'display');
  var ty = startY;
  for (var j=0; j<titleLines.length; j++){
    var lineP = easeOut(pace((local - 0.04 - j * 0.09) / 0.42));
    if (lineP > 0.01) {
      ctx.save();
      ctx.globalAlpha = anim * lineP;
      ctx.fillText(titleLines[j], anchorX, ty + (1 - lineP) * titleSize * 0.42);
      ctx.restore();
    }
    ty += titleSize * 1.18;
  }
  resetTracking();

  var ruleP = easeOut(pace((local - 0.1) / 0.55));
  if (ruleP > 0.01) {
    var ruleW = Math.min(maxW * 0.42, titleSize * 3.2) * ruleP;
    var ruleX = alignCenter ? CFG.W / 2 - ruleW / 2 : padX;
    ctx.save();
    ctx.globalAlpha = anim * 0.92;
    ctx.fillStyle = theme.accent;
    ctx.fillRect(ruleX, ty - titleSize * 0.2, ruleW, Math.max(3, Math.round(titleSize * 0.055)));
    ctx.restore();
  }

  if (subLines.length) {
    ctx.fillStyle = mutedColor;
    ctx.font = fontStr(subSize, D.bodyWeight || 500, 'body');
    var hy = ty + Math.max(14, Math.round(titleSize * 0.18));
    for (var h=0; h<subLines.length; h++){
      var subP = easeOut(pace((local - 0.22 - h * 0.08) / 0.45));
      if (subP > 0.01) {
        ctx.save();
        ctx.globalAlpha = anim * subP;
        ctx.fillText(subLines[h], anchorX, hy + (1 - subP) * subSize * 0.35);
        ctx.restore();
      }
      hy += lineLead;
    }
  }
  ctx.restore();
}

function drawCardShell(x, y, w, h, theme, accent, isTerminal){
  var cs = D.cardStyle || 'rounded';
  var r = cardRadius();
  var fill = isTerminal ? '#08100c' : (theme.surface || '#ffffff');
  var fg = theme.fg;
  if (cs === 'brutal') {
    ctx.fillStyle = accent;
    rr(ctx, x + 10, y + 10, w, h, 0); ctx.fill();
    ctx.fillStyle = fill; rr(ctx, x, y, w, h, 0); ctx.fill();
    ctx.strokeStyle = fg; ctx.lineWidth = 4; rr(ctx, x, y, w, h, 0); ctx.stroke();
  } else if (cs === 'glass') {
    ctx.save();
    ctx.shadowColor = theme.accent; ctx.shadowBlur = 24 + 12 * beatPulse(NOW) * energy();
    var gg = ctx.createLinearGradient(x, y, x + w, y + h);
    gg.addColorStop(0, theme.surface || '#1a1233');
    gg.addColorStop(1, theme.bg || '#0d081b');
    ctx.fillStyle = gg; rr(ctx, x, y, w, h, r); ctx.fill();
    ctx.restore();
    ctx.strokeStyle = theme.accent; ctx.lineWidth = 1.5; rr(ctx, x, y, w, h, r); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.18)'; ctx.lineWidth = 1; rr(ctx, x + 4, y + 4, w - 8, h - 8, Math.max(0, r - 4)); ctx.stroke();
  } else if (cs === 'paper') {
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    rr(ctx, x + 6, y + 7, w, h, r); ctx.fill();
    ctx.fillStyle = fill; rr(ctx, x, y, w, h, r); ctx.fill();
    ctx.strokeStyle = fg; ctx.lineWidth = 1.5; rr(ctx, x, y, w, h, r); ctx.stroke();
    ctx.save();
    ctx.fillStyle = accent; ctx.globalAlpha = 0.85;
    ctx.translate(x + w / 2, y); ctx.rotate(-0.02); ctx.fillRect(-36, -7, 72, 15);
    ctx.restore();
  } else if (cs === 'editorial') {
    ctx.fillStyle = fill; rr(ctx, x, y, w, h, r); ctx.fill();
    ctx.strokeStyle = fg; ctx.globalAlpha = 0.35; ctx.lineWidth = 1; rr(ctx, x, y, w, h, r); ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.fillStyle = accent; ctx.fillRect(x, y, w, 5);
  } else if (cs === 'terminal') {
    ctx.fillStyle = fill; rr(ctx, x, y, w, h, r); ctx.fill();
    ctx.strokeStyle = accent; ctx.globalAlpha = 0.8; ctx.lineWidth = 1.5; rr(ctx, x, y, w, h, r); ctx.stroke();
    ctx.globalAlpha = 0.12; ctx.fillStyle = accent; ctx.fillRect(x, y, w, 28);
    ctx.globalAlpha = 0.45; ctx.fillRect(x, y + 28, w, 1);
    ctx.globalAlpha = 1;
  } else if (cs === 'sharp') {
    ctx.fillStyle = fill; rr(ctx, x, y, w, h, 0); ctx.fill();
    ctx.strokeStyle = fg; ctx.lineWidth = 2; rr(ctx, x, y, w, h, 0); ctx.stroke();
    ctx.fillStyle = accent; ctx.fillRect(x, y, 6, h);
  } else {
    ctx.save();
    ctx.shadowColor = isDarkColor(theme.bg) ? 'rgba(0,0,0,0.4)' : 'rgba(0,0,0,0.12)';
    ctx.shadowBlur = 24; ctx.shadowOffsetY = 8;
    ctx.fillStyle = fill; rr(ctx, x, y, w, h, r); ctx.fill();
    ctx.restore();
    ctx.strokeStyle = fg; ctx.globalAlpha = 0.4; ctx.lineWidth = 1.5; rr(ctx, x, y, w, h, r); ctx.stroke();
    ctx.globalAlpha = 1;
  }
  return fill;
}

function deriveDiagramNodes(active){
  if (Array.isArray(active.nodes) && active.nodes.length) return active.nodes.slice(0, 4);
  if (Array.isArray(active.diagram) && active.diagram.length) return active.diagram.slice(0, 4);
  if (Array.isArray(active.bullets) && active.bullets.length >= 2) {
    return active.bullets.slice(0, 4).map(function(b){ return String(b).split(/[:—-]/)[0].trim().slice(0, 18); });
  }
  return [];
}

function drawCardSheen(x, y, w, h, theme){
  var cs = D.cardStyle || 'rounded';
  if (cs === 'brutal' || cs === 'sharp') return;
  var r = cardRadius();
  var period = 4.2;
  var ph = ((NOW + (MUSIC_SEED % 97) * 0.07) % period) / period;
  var pos = ph * 1.8 - 0.4;
  var sx = x + pos * w;
  var band = Math.max(90, w * 0.22);
  ctx.save();
  rr(ctx, x, y, w, h, r);
  ctx.clip();
  var g = ctx.createLinearGradient(sx - band, y, sx + band, y + h);
  var a = isDarkColor(theme.bg) ? 0.1 : 0.08;
  g.addColorStop(0, 'rgba(255,255,255,0)');
  g.addColorStop(0.5, 'rgba(255,255,255,' + a + ')');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(x, y, w, h);
  ctx.restore();
}

function drawRichVisualCard(active, local, dur, theme, x, y, w, h, opts){
  opts = opts || {};
  var vt = String(active.visualType || '').toLowerCase();
  var accent = active.accentColor || theme.accent;
  var fg = theme.fg;
  var cs = D.cardStyle || 'rounded';
  var isTerminal = vt === 'terminal';
  ctx.save();
  var popIn = easeOut(pace(Math.min(1, local / 0.4)));
  var cardScale = 0.955 + 0.045 * popIn;
  var cardCx = x + w / 2, cardCy = y + h / 2;
  ctx.translate(cardCx, cardCy);
  ctx.scale(cardScale, cardScale);
  ctx.translate(-cardCx, -cardCy);
  if (!opts.hideShell) {
    drawCardShell(x, y, w, h, theme, accent, isTerminal);
    drawCardSheen(x, y, w, h, theme);
  }
  var padL = opts.hideShell ? 12 : (cs === 'sharp' ? 28 : 26);
  if ((isTerminal || cs === 'terminal') && !opts.hideShell) {
    ctx.fillStyle = isTerminal ? '#8b949e' : (theme.muted || fg);
    ctx.font = fontStr(11, 600, 'mono');
    ctx.textAlign = 'left';
    resetTracking();
    var barLabel = String(active.eyebrow || active.role || (isTerminal ? 'shell · ~/workspace' : 'card')).toUpperCase();
    ctx.fillText(barLabel, x + 18, y + 20);
    if (isTerminal) {
      ctx.fillStyle = accent;
      ctx.globalAlpha = 0.28;
      ctx.fillRect(x + 14, y + 29, w - 28, 1);
      ctx.globalAlpha = 0.55 + 0.45 * beatPulse(NOW);
      ctx.beginPath(); ctx.arc(x + w - 22, y + 16, 4, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 1;
    }
  }

  if (vt === 'terminal') {
    var termItems = Array.isArray(active.terminalLines) && active.terminalLines.length
      ? active.terminalLines
      : (Array.isArray(active.commands) && active.commands.length
        ? active.commands.map(function(c){ return { kind: 'cmd', text: String(c) }; })
        : (Array.isArray(active.terminal) && active.terminal.length
          ? active.terminal.map(function(line){
              var s = String(line || '').trim();
              if (s.indexOf('$ ') === 0) return { kind: 'cmd', text: s.slice(2) };
              if (/blocked|killed|error|fail|leak/i.test(s)) return { kind: 'err', text: s };
              if (/pass|ok|done|verified/i.test(s)) return { kind: 'ok', text: s };
              return { kind: 'out', text: s };
            })
          : []));
    if (!termItems.length) {
      vt = 'text-mask';
    } else {
    var totalChars = termItems.reduce(function(n, item){ return n + String(item.text).length; }, 0);
    var shownChars = Math.floor(Math.min(1, local / Math.max(0.7, dur * 0.52)) * totalChars);
    var termSize = Math.max(15, Math.min(28, Math.floor((h - 76) / Math.max(3, termItems.length) * 0.46)));
    ctx.font = fontStr(termSize, 600, 'mono');
    ctx.textAlign = 'left';
    resetTracking();
    var lineStep = Math.max(termSize + 12, Math.min(54, (h - 76) / Math.max(2, termItems.length + 1)));
    var blockH = termItems.length * lineStep;
    var cy = y + Math.max(opts.hideShell ? 36 : 64, (h - blockH) / 2 + termSize * 0.35);
    var acc = 0;
    var blinkOn = Math.floor(NOW * 2.6) % 2 === 0;
    ctx.save();
    ctx.beginPath(); ctx.rect(x + 8, y + 8, w - 16, h - 16); ctx.clip();
    for (var i = 0; i < termItems.length && cy < y + h - 18; i++) {
      var item = termItems[i];
      var line = String(item.text || '');
      var take = Math.max(0, Math.min(line.length, shownChars - acc));
      acc += line.length;
      if (take <= 0 && i > 0) break;
      ctx.fillStyle = 'rgba(148,163,184,0.45)';
      ctx.fillText(String(i + 1).padStart(2, '0'), x + padL, cy);
      var codeX = x + padL + termSize * 1.9;
      var maxCodeW = Math.max(120, (x + w - 22) - (codeX + termSize * 1.2));
      var cursorOn = blinkOn && take > 0 && (take < line.length || i === termItems.length - 1 || acc >= shownChars);
      var visible = line.slice(0, take) + (cursorOn ? (item.kind === 'cmd' ? '▌' : '▌') : '');
      var wrapped = wrap(ctx, visible, maxCodeW).slice(0, 2);
      if (item.kind === 'cmd') {
        ctx.fillStyle = accent;
        ctx.fillText('$', codeX, cy);
        ctx.fillStyle = isTerminal || isDarkColor(theme.bg) ? '#f2f7f3' : fg;
        for (var wi = 0; wi < wrapped.length && cy < y + h - 16; wi++) {
          ctx.fillText(wrapped[wi], codeX + termSize * 1.1, cy);
          if (wi + 1 < wrapped.length) cy += termSize + 8;
        }
      } else {
        ctx.fillStyle = item.kind === 'err' ? '#ff6b6b' : (item.kind === 'ok' ? '#4ade80' : '#a1b5ab');
        for (var wo = 0; wo < wrapped.length && cy < y + h - 16; wo++) {
          ctx.fillText(wrapped[wo], codeX, cy);
          if (wo + 1 < wrapped.length) cy += termSize + 8;
        }
      }
      cy += lineStep;
    }
    ctx.restore();
    }
  }
  if (vt === 'diagram') {
    var nodes = deriveDiagramNodes(active);
    if (!nodes.length) {
      vt = 'text-mask';
    } else {
    var vertical = w < h * 1.55;
    var nodeR = cs === 'glass' ? 18 : cs === 'paper' ? 8 : cs === 'rounded' ? 8 : cs === 'editorial' ? 2 : 0;
    var pulseIdx = Math.min(nodes.length - 1, Math.floor((local / Math.max(0.8, dur * 0.85)) * nodes.length));
    var signalProg = (local * 0.9) % 1;
    if (vertical) {
      var vpad = 24, vgap = 18;
      var nh = Math.min(64, (h - vpad * 2 - vgap * (nodes.length - 1)) / nodes.length);
      var nw = w - vpad * 2;
      var totalH = nh * nodes.length + vgap * (nodes.length - 1);
      var y0 = y + (h - totalH) / 2;
      for (var vni = 0; vni < nodes.length; vni++) {
        var vAppear = easeOut(pace((local - vni * 0.25) * 2.6));
        if (vAppear <= 0.02) continue;
        var ny = y0 + vni * (nh + vgap);
        var nx = x + vpad;
        var vHot = vni === pulseIdx || vni === nodes.length - 1;
        var vPulse = vHot ? 1 + 0.025 * beatPulse(NOW) * energy() : 1;
        var vScale = (0.93 + 0.07 * vAppear) * vPulse;
        ctx.save();
        ctx.globalAlpha = vAppear;
        ctx.translate(nx + nw / 2, ny + nh / 2);
        ctx.scale(vScale, vScale);
        if (vHot) { ctx.shadowColor = accent; ctx.shadowBlur = 16 + 8 * beatPulse(NOW); }
        ctx.fillStyle = vHot ? accent : (theme.bg || '#f9fafb');
        ctx.strokeStyle = vHot ? accent : fg; ctx.lineWidth = vHot ? 2.5 : 1.5;
        rr(ctx, -nw / 2, -nh / 2, nw, nh, nodeR);
        ctx.fill(); ctx.stroke();
        ctx.shadowBlur = 0;
        var vLabel = String(nodes[vni]);
        var vfs = Math.min(17, Math.max(11, Math.round(nh * 0.32)));
        ctx.font = fontStr(vfs, 700, 'body');
        while (ctx.measureText(vLabel).width > nw - 24 && vfs > 10) { vfs--; ctx.font = fontStr(vfs, 700, 'body'); }
        ctx.fillStyle = vHot ? (isDarkColor(accent) ? '#ffffff' : '#0b0b0c') : fg;
        ctx.textAlign = 'center';
        ctx.fillText(vLabel, 0, vfs * 0.35);
        ctx.restore();
        if (vni < nodes.length - 1) {
          var arrowBob = Math.sin(NOW * 4 + vni * 1.4) * 2.2;
          ctx.save();
          ctx.fillStyle = accent;
          ctx.font = fontStr(20, 800, 'body');
          ctx.textAlign = 'center';
          ctx.fillText('↓', x + w / 2, ny + nh + vgap / 2 + 7 + arrowBob);
          ctx.restore();
        }
      }
    } else {
      var pad = 26;
      var gap = 24;
      var nwH = (w - pad * 2 - gap * (nodes.length - 1)) / nodes.length;
      var nhH = Math.min(92, h - 84);
      var nyH = y + (h - nhH) / 2;
      for (var ni = 0; ni < nodes.length; ni++) {
        var appear = easeOut(pace((local - ni * 0.25) * 2.6));
        if (appear <= 0.02) continue;
        var nxH = x + pad + ni * (nwH + gap);
        var hHot = ni === pulseIdx || ni === nodes.length - 1;
        var hPulse = hHot ? 1 + 0.03 * beatPulse(NOW) * energy() : 1;
        var hScale = (0.92 + 0.08 * appear) * hPulse;
        ctx.save();
        ctx.globalAlpha = appear;
        ctx.translate(nxH + nwH / 2, nyH + nhH / 2);
        ctx.scale(hScale, hScale);
        if (hHot) { ctx.shadowColor = accent; ctx.shadowBlur = 18 + 8 * beatPulse(NOW); }
        ctx.fillStyle = hHot ? accent : (theme.bg || '#f9fafb');
        ctx.strokeStyle = hHot ? accent : fg; ctx.lineWidth = hHot ? 2.5 : 1.5;
        rr(ctx, -nwH / 2, -nhH / 2, nwH, nhH, nodeR);
        ctx.fill(); ctx.stroke();
        ctx.shadowBlur = 0;
        ctx.font = fontStr(10, 700, 'mono');
        ctx.fillStyle = hHot ? (isDarkColor(accent) ? 'rgba(255,255,255,0.72)' : 'rgba(11,11,12,0.65)') : (theme.muted || fg);
        ctx.textAlign = 'left';
        ctx.fillText('0' + (ni + 1), -nwH / 2 + 10, -nhH / 2 + 18);
        var hLabel = String(nodes[ni]);
        var hfs = Math.min(16, Math.max(10, Math.round(nwH / 8.5)));
        ctx.font = fontStr(hfs, 700, 'body');
        while (ctx.measureText(hLabel).width > nwH - 16 && hfs > 9) { hfs--; ctx.font = fontStr(hfs, 700, 'body'); }
        ctx.fillStyle = hHot ? (isDarkColor(accent) ? '#ffffff' : '#0b0b0c') : fg;
        ctx.textAlign = 'center';
        ctx.fillText(hLabel, 0, hfs * 0.42);
        ctx.restore();
        if (ni < nodes.length - 1) {
          var ax = nxH + nwH + 4;
          var ay = nyH + nhH / 2;
          ctx.save();
          ctx.strokeStyle = accent;
          ctx.lineWidth = 2;
          ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(ax + gap - 8, ay); ctx.stroke();
          var dotX = ax + (gap - 8) * signalProg;
          ctx.shadowColor = accent; ctx.shadowBlur = 8;
          ctx.fillStyle = fg;
          ctx.beginPath(); ctx.arc(dotX, ay, 3.4, 0, Math.PI * 2); ctx.fill();
          ctx.restore();
        }
      }
    }
    }
  }
  if (vt === 'stat') {
    var st = active.stat || null;
    if (!st) {
      vt = 'text-mask';
    } else {
    var targetVal = Number(st.value) || 0;
    var p = easeOut(Math.min(1, local / Math.max(0.8, dur * 0.55)));
    var val = targetVal === 0 ? Math.max(0, Math.round((1 - p) * 18)) : Math.round(targetVal * p);
    var statSize = Math.round(Math.min(82, Math.max(36, h * 0.30)));
    var ringR = Math.round(Math.min(w, h) * 0.24);
    var cxS = x + w / 2;
    var cyS = y + h * 0.42;
    var ringPulse = beatPulse(NOW) * energy();
    ctx.save();
    ctx.translate(cxS, cyS);
    ctx.rotate(NOW * 0.18);
    ctx.strokeStyle = theme.border || 'rgba(128,128,128,0.25)';
    ctx.lineWidth = 2;
    for (var ti = 0; ti < 36; ti++) {
      var ta = (ti / 36) * Math.PI * 2;
      ctx.globalAlpha = 0.35 + 0.25 * Math.sin(ta * 3 + NOW * 1.5);
      ctx.beginPath();
      ctx.moveTo(Math.cos(ta) * (ringR + 12), Math.sin(ta) * (ringR + 12));
      ctx.lineTo(Math.cos(ta) * (ringR + 20), Math.sin(ta) * (ringR + 20));
      ctx.stroke();
    }
    ctx.restore();
    ctx.save();
    ctx.strokeStyle = theme.border || 'rgba(128,128,128,0.25)';
    ctx.lineWidth = 5;
    ctx.beginPath(); ctx.arc(cxS, cyS, ringR, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = accent;
    ctx.lineWidth = 5;
    ctx.shadowColor = accent;
    ctx.shadowBlur = 10 + 14 * ringPulse;
    ctx.beginPath(); ctx.arc(cxS, cyS, ringR, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * p); ctx.stroke();
    var capA = -Math.PI / 2 + Math.PI * 2 * p;
    ctx.fillStyle = accent;
    ctx.beginPath(); ctx.arc(cxS + Math.cos(capA) * ringR, cyS + Math.sin(capA) * ringR, 5 + 1.5 * ringPulse, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    ctx.save();
    ctx.textAlign = 'center';
    ctx.fillStyle = accent;
    setTracking();
    ctx.font = fontStr(statSize, D.displayWeight || 800, 'display');
    var numScale = 1 + 0.06 * (1 - p) + 0.02 * ringPulse * p;
    ctx.translate(cxS, cyS);
    ctx.scale(numScale, numScale);
    ctx.fillText(String(st.prefix || '') + val + String(st.suffix || ''), 0, statSize * 0.32);
    ctx.restore();
    resetTracking();
    ctx.fillStyle = fg;
    ctx.font = fontStr(Math.max(16, Math.min(28, Math.round(h * 0.085))), 700, 'body');
    var statLabel = String(st.label || '');
    ctx.fillText(statLabel, cxS, cyS + ringR + 34);
    var pills = Array.isArray(active.bullets) && active.bullets.length ? active.bullets.slice(0, 3) : statLabel.split(/\\s*[—+·]\\s*/).filter(Boolean).slice(0, 3);
    if (pills.length > 1) {
      var pillY = cyS + ringR + 54;
      ctx.font = fontStr(12, 600, 'mono');
      var totalPW = pills.reduce(function(n, s){ return n + ctx.measureText(String(s)).width + 26; }, -8);
      var pxS = cxS - totalPW / 2;
      for (var pi = 0; pi < pills.length; pi++) {
        var pillRaw = easeOut(Math.min(1, Math.max(0, (local - 0.35 - pi * 0.18) * 3)));
        if (pillRaw <= 0.05) continue;
        var pillAppeared = easeEmphasis(Math.min(1, Math.max(0, (local - 0.35 - pi * 0.18) * 3)));
        var pt = String(pills[pi]);
        var pw = ctx.measureText(pt).width + 18;
        ctx.save();
        ctx.globalAlpha = pillRaw;
        ctx.translate(pxS + pw / 2, pillY + 12);
        ctx.scale(0.7 + 0.3 * pillAppeared, 0.7 + 0.3 * pillAppeared);
        ctx.fillStyle = theme.bg || '#111111';
        ctx.strokeStyle = accent; ctx.lineWidth = 1;
        rr(ctx, -pw / 2, -12, pw, 24, 6); ctx.fill(); ctx.stroke();
        ctx.fillStyle = fg; ctx.textAlign = 'left';
        ctx.fillText(pt, -pw / 2 + 9, 4);
        ctx.restore();
        pxS += pw + 8;
      }
    }
    }
  }
  if (vt === 'checklist') {
    var items = Array.isArray(active.bullets) && active.bullets.length ? active.bullets.slice(0, 4) : [];
    if (!items.length) {
      vt = 'text-mask';
    } else {
    var rowY = y + 22;
    if (!opts.hideHeadline) {
      ctx.fillStyle = accent;
      ctx.font = fontStr(12, 700, 'mono');
      ctx.textAlign = 'left';
      ctx.fillText(String(active.eyebrow || active.role || 'CHECKLIST').toUpperCase(), x + 28, y + 36);
      ctx.fillStyle = fg;
      ctx.font = fontStr(Math.min(24, Math.max(16, Math.round(w / 24))), D.displayWeight || 800, 'display');
      ctx.fillText(String(active.headline || ''), x + 28, y + 66);
      rowY = y + 92;
    }
    var availH = (y + h - 22) - rowY;
    var rowGap = 12;
    var rowH = Math.min(68, Math.max(40, (availH - rowGap * Math.max(0, items.length - 1)) / Math.max(1, items.length)));
    var itemFs = Math.max(15, Math.min(18, Math.round(rowH * 0.30)));
    var activeRow = Math.min(items.length - 1, Math.floor(local / Math.max(0.35, dur / Math.max(1, items.length))));
    for (var ci = 0; ci < items.length; ci++) {
      var cRaw = Math.min(1, Math.max(0, (local - ci * 0.25) * 2.8));
      var cApp = easeOut(cRaw);
      if (cApp <= 0.02) continue;
      var isActiveRow = ci === activeRow;
      var ry = rowY + ci * (rowH + rowGap) + (1 - cApp) * 12;
      ctx.save();
      ctx.globalAlpha = cApp;
      ctx.fillStyle = isActiveRow ? (theme.surface || theme.bg || '#1a1a1a') : (opts.hideShell ? (theme.surface || '#ffffff') : (theme.bg || '#111111'));
      if (isActiveRow) { ctx.shadowColor = accent; ctx.shadowBlur = 12 + 8 * beatPulse(NOW); }
      ctx.strokeStyle = isActiveRow ? accent : (theme.border || 'rgba(128,128,128,0.25)');
      ctx.lineWidth = isActiveRow ? 2 : 1.5;
      rr(ctx, x + 24, ry, w - 48, rowH, 10);
      ctx.fill(); ctx.stroke();
      ctx.shadowBlur = 0;
      var checkPop = easeEmphasis(Math.min(1, Math.max(0, (local - ci * 0.25 - 0.12) * 3.4)));
      ctx.save();
      ctx.translate(x + 46, ry + rowH / 2);
      ctx.scale(0.6 + 0.4 * checkPop, 0.6 + 0.4 * checkPop);
      ctx.fillStyle = accent;
      ctx.beginPath(); ctx.arc(0, 0, Math.min(12, rowH * 0.26), 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = isDarkColor(accent) ? '#ffffff' : '#0b0b0c';
      ctx.font = fontStr(itemFs, 800, 'body');
      ctx.textAlign = 'center';
      ctx.fillText('✓', 0, itemFs * 0.36);
      ctx.restore();
      ctx.fillStyle = fg;
      ctx.font = fontStr(itemFs, 600, 'body');
      ctx.textAlign = 'left';
      ctx.fillText(String(items[ci]), x + 68, ry + rowH * 0.58);
      ctx.restore();
    }
    }
  }
  if (vt === 'compare') {
    var cmp = active.compare && typeof active.compare === 'object' ? active.compare : null;
    var bItems = Array.isArray(active.beforeItems) && active.beforeItems.length
      ? active.beforeItems.slice(0, 3)
      : (cmp && cmp.before ? [String(cmp.before)] : []);
    var aItems = Array.isArray(active.afterItems) && active.afterItems.length
      ? active.afterItems.slice(0, 3)
      : (cmp && cmp.after ? [String(cmp.after)] : []);
    if (!bItems.length || !aItems.length) {
      vt = 'text-mask';
    } else {
      var split = easeInOut(Math.min(1, local / Math.max(0.55, Math.min(0.9, dur * 0.3))));
      var divX = x + w * (0.82 - 0.32 * split);
      var leftFill = isDarkColor(theme.bg) ? '#23232a' : '#e7e2d8';
      var leftInk = isDarkColor(leftFill) ? '#f4f4f5' : '#111111';
      var rightInk = isDarkColor(accent) ? '#ffffff' : '#0b0b0c';
      ctx.save();
      rr(ctx, x, y, w, h, opts.hideShell ? 0 : cardRadius());
      ctx.clip();
      var cmpFs = Math.max(15, Math.min(20, Math.round(h / 18)));
      var cmpStep = Math.max(54, Math.min(78, (h - 110) / Math.max(1, Math.max(bItems.length, aItems.length))));
      var halfMaxW = Math.max(120, w * 0.5 - 52);
      // Left half (clipped at divider; settles at 50% width so text is never clipped)
      ctx.save();
      ctx.beginPath(); ctx.rect(x, y, Math.max(0, divX - x), h); ctx.clip();
      ctx.fillStyle = leftFill;
      ctx.fillRect(x, y, divX - x, h);
      ctx.fillStyle = leftInk;
      ctx.font = fontStr(20, D.displayWeight || 800, 'display');
      ctx.textAlign = 'left';
      ctx.fillText(String(active.beforeLabel || 'BEFORE'), x + 28, y + 48);
      ctx.font = fontStr(cmpFs, 600, 'body');
      for (var bi = 0; bi < bItems.length; bi++) {
        var bLines = wrap(ctx, '✕  ' + String(bItems[bi]), halfMaxW).slice(0, 2);
        for (var bli = 0; bli < bLines.length; bli++) {
          ctx.fillText(bLines[bli], x + 28, y + 104 + bi * cmpStep + bli * (cmpFs + 6));
        }
      }
      ctx.restore();
      // Right half (clipped at divider; settles at 50% width so text is never clipped)
      ctx.save();
      ctx.beginPath(); ctx.rect(divX, y, Math.max(0, x + w - divX), h); ctx.clip();
      ctx.fillStyle = accent;
      ctx.fillRect(divX, y, x + w - divX, h);
      var shimmerX = divX + ((NOW * 0.45) % 1) * (x + w - divX + 160) - 80;
      var shimmerG = ctx.createLinearGradient(shimmerX - 70, y, shimmerX + 70, y + h);
      shimmerG.addColorStop(0, 'rgba(255,255,255,0)');
      shimmerG.addColorStop(0.5, 'rgba(255,255,255,0.16)');
      shimmerG.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = shimmerG;
      ctx.fillRect(divX, y, x + w - divX, h);
      var rightReveal = Math.min(1, Math.max(0, (split - 0.86) / 0.14));
      ctx.globalAlpha = rightReveal;
      ctx.fillStyle = rightInk;
      ctx.font = fontStr(20, D.displayWeight || 800, 'display');
      ctx.textAlign = 'left';
      var rightTextX = x + w * 0.5 + 24;
      ctx.fillText(String(active.afterLabel || 'AFTER'), rightTextX, y + 48);
      ctx.font = fontStr(cmpFs, 700, 'body');
      for (var ai = 0; ai < aItems.length; ai++) {
        var aSlide = easeOut(pace((local - 0.35 - ai * 0.1) / 0.4));
        var aLines = wrap(ctx, '✓  ' + String(aItems[ai]), halfMaxW).slice(0, 2);
        ctx.save();
        ctx.globalAlpha = rightReveal * Math.max(0, Math.min(1, aSlide));
        for (var ali = 0; ali < aLines.length; ali++) {
          ctx.fillText(aLines[ali], rightTextX + (1 - aSlide) * 12, y + 104 + ai * cmpStep + ali * (cmpFs + 6));
        }
        ctx.restore();
      }
      ctx.restore();
      // Divider line + handle placed in header band (never overlapping items)
      ctx.save();
      var divPulse = beatPulse(NOW) * energy();
      ctx.fillStyle = fg;
      ctx.fillRect(divX - 1.5, y, 3, h);
      ctx.shadowColor = accent; ctx.shadowBlur = 10 + 10 * divPulse;
      ctx.fillStyle = fg;
      ctx.beginPath(); ctx.arc(divX, y + 42, 15 + 1.5 * divPulse, 0, Math.PI * 2); ctx.fill();
      ctx.shadowBlur = 0;
      ctx.fillStyle = theme.bg || '#111111';
      ctx.font = fontStr(13, 800, 'mono');
      ctx.textAlign = 'center';
      ctx.fillText('↔', divX, y + 47);
      ctx.restore();
      ctx.restore();
    }
  }
  if (vt !== 'terminal' && vt !== 'diagram' && vt !== 'stat' && vt !== 'checklist' && vt !== 'compare') {
    vt = 'text-mask';
  }
  if (vt === 'text-mask') {
    var maskLabel = String(active.onScreenText || active.headline || active.text || '').toUpperCase();
    var mCanvas = document.createElement('canvas');
    mCanvas.width = Math.max(1, Math.round(w));
    mCanvas.height = Math.max(1, Math.round(h));
    var mCtx = mCanvas.getContext('2d');
    mCtx.textAlign = 'center';
    mCtx.textBaseline = 'middle';
    try { mCtx.letterSpacing = D.displayTracking || '0px'; } catch(e) {}
    var mFit = fitLines(mCtx, maskLabel, w * 0.80, {
      size: Math.round(Math.min(w * 0.13, h * 0.26, 114)),
      minSize: 14, maxLines: 4, maxH: h * 0.80,
      weight: D.displayWeight || 900, kind: 'display', lineHeight: 1.12,
    });
    var mSize = mFit.size;
    var mLines = mFit.lines;
    var mStartY = mCanvas.height / 2 - ((mLines.length - 1) * mSize * 0.56);
    for (var ml = 0; ml < mLines.length; ml++) {
      mCtx.fillStyle = '#000000';
      mCtx.fillText(mLines[ml], mCanvas.width / 2, mStartY + ml * mSize * 1.12);
    }
    mCtx.globalCompositeOperation = 'source-in';
    if (screenVid && screenVid.readyState >= 2) {
      mCtx.drawImage(screenVid, 0, 0, mCanvas.width, mCanvas.height);
    } else {
      var mg = mCtx.createLinearGradient(0, 0, mCanvas.width, mCanvas.height);
      var shift = (local * 0.35) % 1;
      mg.addColorStop(0, accent);
      mg.addColorStop(Math.max(0.05, Math.min(0.95, 0.4 + 0.3 * Math.sin(shift * Math.PI * 2))), fg);
      mg.addColorStop(1, accent);
      mCtx.fillStyle = mg;
      mCtx.fillRect(0, 0, mCanvas.width, mCanvas.height);
    }
    ctx.drawImage(mCanvas, x, y);
  }
  if (!opts.hideShell && dur > 0.5) {
    var progW = Math.max(0, Math.min(1, local / dur)) * Math.max(24, w - 28);
    ctx.save();
    ctx.fillStyle = accent;
    ctx.globalAlpha = 0.35;
    ctx.fillRect(x + 14, y + h - 6, progW, 2);
    ctx.globalAlpha = 0.9;
    ctx.shadowColor = accent; ctx.shadowBlur = 8;
    ctx.beginPath(); ctx.arc(x + 14 + progW, y + h - 5, 2.8, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}

function drawHalftoneWipe(progress, color){
  if (progress <= 0 || progress >= 1) return;
  var cols = 16, rows = 9;
  var cw = CFG.W / cols, ch = CFG.H / rows;
  var maxR = Math.hypot(cw, ch) * 0.58;
  ctx.save();
  ctx.fillStyle = color;
  for (var r = 0; r < rows; r++) {
    for (var c = 0; c < cols; c++) {
      var delay = ((c / cols) * 0.45 + (r / rows) * 0.25);
      var p = Math.max(0, Math.min(1, (progress - delay) / 0.35));
      if (p <= 0) continue;
      ctx.beginPath();
      ctx.arc(c * cw + cw / 2, r * ch + ch / 2, p * maxR, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

function drawTransitionOverlay(kind, progress, color){
  var p = Math.max(0, Math.min(1, progress));
  if (p <= 0.002 || p >= 0.998) return;
  if (!kind || kind === 'none') return;
  if (kind === 'halftone') { drawHalftoneWipe(p, color); return; }
  ctx.save();
  var W = CFG.W, H = CFG.H;
  if (kind === 'fade') {
    ctx.globalAlpha = Math.pow(p, 1.25) * 0.97;
    ctx.fillStyle = '#08080b';
    ctx.fillRect(0, 0, W, H);
  } else if (kind === 'flash') {
    var fg2 = ctx.createRadialGradient(W / 2, H / 2, 0, W / 2, H / 2, Math.hypot(W, H) * 0.6);
    fg2.addColorStop(0, '#ffffff');
    fg2.addColorStop(0.55, '#f7f3e8');
    fg2.addColorStop(1, color);
    ctx.globalAlpha = Math.min(1, p) * 0.96;
    ctx.fillStyle = fg2;
    ctx.fillRect(0, 0, W, H);
  } else if (kind === 'zoom-morph') {
    ctx.globalAlpha = Math.pow(p, 1.1);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.rect(0, 0, W, H);
    var zr = p * Math.hypot(W, H) * 0.6;
    if (zr > 1) ctx.arc(W / 2, H / 2, zr, 0, Math.PI * 2, true);
    ctx.fill('evenodd');
    ctx.globalAlpha = Math.pow(p, 2.2) * 0.9;
    ctx.fillRect(W / 2 - W * 0.5 * p, H / 2 - H * 0.5 * p, W * p, H * p);
  } else if (kind === 'wipe') {
    var skew = H * 0.24;
    var w = W * p + skew;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, 0); ctx.lineTo(w + skew, 0); ctx.lineTo(w, H); ctx.lineTo(0, H);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = isDarkColor(color) ? '#ffffff' : '#0b0b0c';
    ctx.globalAlpha = 0.5;
    ctx.lineWidth = 6;
    ctx.beginPath(); ctx.moveTo(w + skew, 0); ctx.lineTo(w, H); ctx.stroke();
  } else if (kind === 'pan-slide') {
    var sx = W * (1 - p);
    ctx.fillStyle = color;
    ctx.fillRect(sx, 0, W * p, H);
    ctx.fillStyle = isDarkColor(color) ? '#ffffff' : '#0b0b0c';
    ctx.globalAlpha = 0.35;
    ctx.fillRect(sx, 0, 6, H);
  } else if (kind === 'shutter') {
    ctx.fillStyle = color;
    var hh = H * 0.5 * p;
    ctx.fillRect(0, 0, W, hh);
    ctx.fillRect(0, H - hh, W, hh);
    ctx.strokeStyle = isDarkColor(color) ? '#ffffff' : '#0b0b0c';
    ctx.globalAlpha = 0.35;
    ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(0, hh); ctx.lineTo(W, hh); ctx.moveTo(0, H - hh); ctx.lineTo(W, H - hh); ctx.stroke();
  } else if (kind === 'iris') {
    var hole = (1 - p) * Math.hypot(W, H) * 0.62;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.rect(0, 0, W, H);
    if (hole > 1) ctx.arc(W / 2, H / 2, hole, 0, Math.PI * 2, true);
    ctx.fill('evenodd');
    if (hole > 1) {
      ctx.strokeStyle = isDarkColor(color) ? '#ffffff' : '#0b0b0c';
      ctx.globalAlpha = 0.4;
      ctx.lineWidth = 6;
      ctx.beginPath(); ctx.arc(W / 2, H / 2, hole, 0, Math.PI * 2); ctx.stroke();
    }
  } else if (kind === 'slide-up') {
    var upH = H * p;
    ctx.fillStyle = color;
    ctx.fillRect(0, H - upH, W, upH);
    ctx.fillStyle = isDarkColor(color) ? '#ffffff' : '#0b0b0c';
    ctx.globalAlpha = 0.45;
    ctx.fillRect(0, H - upH - 3, W, 6);
  } else if (kind === 'curtain') {
    var hw = W * 0.5 * p;
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, hw, H);
    ctx.fillRect(W - hw, 0, hw, H);
    if (hw > 1) {
      ctx.fillStyle = isDarkColor(color) ? '#ffffff' : '#0b0b0c';
      ctx.globalAlpha = 0.5;
      ctx.fillRect(W / 2 - 4, 0, 8, H);
    }
  } else if (kind === 'stripe-wipe') {
    var bands = 7, bw = W / bands;
    for (var sk = 0; sk < bands; sk++) {
      var q = Math.max(0, Math.min(1, p * 1.45 - sk * 0.065));
      if (q <= 0.002) continue;
      var sh2 = H * q;
      ctx.fillStyle = color;
      ctx.globalAlpha = sk % 2 === 0 ? 0.98 : 0.88;
      ctx.fillRect(sk * bw, H - sh2, bw + 1, sh2);
      ctx.fillStyle = isDarkColor(color) ? '#ffffff' : '#0b0b0c';
      ctx.globalAlpha = 0.3;
      ctx.fillRect(sk * bw, H - sh2 - 2, bw + 1, 4);
    }
  } else if (kind === 'glitch') {
    var rows = 18, rh = H / rows;
    for (var r = 0; r < rows; r++) {
      var hsh = ((r * 2654435761) >>> 0) % 100 / 100;
      if (hsh > p) continue;
      var shift = (hsh * 2 - 1) * W * 0.07 * (1 - p + 0.2);
      var x0 = shift > 0 ? 0 : shift;
      ctx.fillStyle = r % 3 === 0 ? color : (r % 3 === 1 ? '#f4efe4' : (isDarkColor(color) ? '#f4efe4' : '#0b0b0c'));
      ctx.globalAlpha = 0.92;
      ctx.fillRect(x0, r * rh, W + Math.abs(shift) + 1, rh + 1);
    }
  } else {
    ctx.globalAlpha = p * 0.55;
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, W, H);
  }
  ctx.restore();
}

function drawFrameOverlay(theme){
  var fm = CFG.frame || 'clean';
  if (fm === 'none' || fm === 'clean' || fm === 'browser') return;
  var accent = theme.accent, fg = theme.fg;
  ctx.save();
  if (fm === 'cinema') {
    var barTop = CFG.H * 0.055, barBot = CFG.H * 0.05;
    ctx.fillStyle = '#050506';
    ctx.fillRect(0, 0, CFG.W, barTop);
    ctx.fillRect(0, CFG.H - barBot, CFG.W, barBot);
    ctx.fillStyle = accent; ctx.globalAlpha = 0.8;
    ctx.fillRect(0, barTop - 1, CFG.W, 1);
    ctx.fillRect(0, CFG.H - barBot, CFG.W, 1);
    ctx.globalAlpha = 0.75;
    ctx.fillRect(CFG.W * 0.035, barTop / 2 - 2, 28, 4);
    ctx.fillRect(CFG.W - CFG.W * 0.035 - 28, barTop / 2 - 2, 28, 4);
  } else if (fm === 'brutal') {
    ctx.strokeStyle = fg || accent; ctx.lineWidth = 8;
    ctx.strokeRect(4, 4, CFG.W - 8, CFG.H - 8);
    ctx.fillStyle = accent;
    ctx.fillRect(0, 0, 86, 12);
    ctx.fillRect(CFG.W - 86, CFG.H - 12, 86, 12);
  } else if (fm === 'print') {
    var m = Math.round(Math.min(CFG.W, CFG.H) * 0.028);
    ctx.fillStyle = theme.surface || theme.bg;
    ctx.fillRect(0, 0, CFG.W, m); ctx.fillRect(0, CFG.H - m, CFG.W, m);
    ctx.fillRect(0, 0, m, CFG.H); ctx.fillRect(CFG.W - m, 0, m, CFG.H);
    ctx.strokeStyle = fg; ctx.globalAlpha = 0.35; ctx.lineWidth = 1;
    ctx.strokeRect(m - 0.5, m - 0.5, CFG.W - m * 2 + 1, CFG.H - m * 2 + 1);
    ctx.globalAlpha = 0.8; ctx.fillStyle = accent;
    ctx.fillRect(m, m, 46, 3);
  } else if (fm === 'terminal') {
    var ti = Math.round(Math.min(CFG.W, CFG.H) * 0.028);
    ctx.strokeStyle = accent; ctx.globalAlpha = 0.75; ctx.lineWidth = 2;
    ctx.strokeRect(ti, ti, CFG.W - ti * 2, CFG.H - ti * 2);
    var cl = 26;
    ctx.beginPath();
    ctx.moveTo(ti, ti + cl); ctx.lineTo(ti, ti); ctx.lineTo(ti + cl, ti);
    ctx.moveTo(CFG.W - ti, CFG.H - ti - cl); ctx.lineTo(CFG.W - ti, CFG.H - ti); ctx.lineTo(CFG.W - ti - cl, CFG.H - ti);
    ctx.stroke();
    ctx.fillStyle = accent;
    ctx.fillRect(ti, ti, 8, 8);
    ctx.fillRect(CFG.W - ti - 8, CFG.H - ti - 8, 8, 8);
  } else if (fm === 'minimal') {
    var mi = Math.round(Math.min(CFG.W, CFG.H) * 0.022);
    ctx.strokeStyle = theme.muted || fg; ctx.globalAlpha = 0.4; ctx.lineWidth = 1;
    ctx.strokeRect(mi, mi, CFG.W - mi * 2, CFG.H - mi * 2);
    ctx.fillStyle = accent; ctx.globalAlpha = 0.9;
    ctx.fillRect(mi, mi, 30, 2);
  }
  ctx.restore();
}

function drawSplitScene(active, idx, local, dur, elapsed, theme, isLand){
  var accent = active.accentColor || theme.accent;
  var fg = theme.fg;
  var muted = theme.muted;
  var isIntro = idx === 0;
  var isOutro = idx === CFG.scenes.length - 1 && CFG.scenes.length > 2;

  drawBackdrop(theme);

  var splitVid = customVids[idx] || screenVid;
  if (isIntro || isOutro || !splitVid) {
    drawTitleCard(active, isOutro, local, theme, isLand);
    return;
  }

  var videoOnLeft = active.side ? (active.side === 'left') : (idx % 2 === 1);
  var enter = easeOut(pace(local * 2.4));
  var slidePx = (1 - enter) * 44;

  var marginX = CFG.W * 0.05;
  var topY = CFG.H * 0.11;
  var bottomReserve = CFG.captionStyle === 'off' ? CFG.H * 0.08 : CFG.H * 0.15;
  var availH = CFG.H - topY - bottomReserve;
  var vidW = CFG.W * 0.54;
  var vidAspect = (splitVid.videoWidth || 1280) / Math.max(1, splitVid.videoHeight || 720);
  var vidH = vidW / vidAspect;
  if (vidH > availH) { vidH = availH; vidW = vidH * vidAspect; }
  var vidY = topY + (availH - vidH) / 2;

  var copyW = CFG.W * 0.34;
  var vidX = videoOnLeft ? marginX - slidePx : (CFG.W - marginX - vidW + slidePx);
  var copyX = videoOnLeft ? (CFG.W - marginX - copyW + slidePx * 0.6) : (marginX - slidePx * 0.6);

  ctx.save();
  ctx.globalAlpha = enter;
  var shotKindSplit = String(active.shot || '').toLowerCase();
  if (active.visualType && (!splitVid || (shotKindSplit !== 'split' && !customVids[idx]))) {
    drawRichVisualCard(active, local, dur, theme, vidX, vidY, vidW, vidH);
  } else {
    ctx.fillStyle = fg;
    rr(ctx, vidX + 8, vidY + 8, vidW, vidH, 6);
    ctx.fill();

    ctx.save();
    rr(ctx, vidX, vidY, vidW, vidH, 6);
    ctx.clip();
    ctx.fillStyle = theme.surface || '#ffffff';
    ctx.fillRect(vidX, vidY, vidW, vidH);

    var firstShotSplit = String((CFG.scenes[0] && CFG.scenes[0].shot) || '').toLowerCase();
    var introUiSplit = firstShotSplit === 'full-bleed-ui' || firstShotSplit === 'zoom-to-element' || firstShotSplit === 'cursor-follow' || firstShotSplit === 'device-frame' || firstShotSplit === 'split';
    var screenElapsed = Math.max(0, elapsed - (introUiSplit ? 0 : (sceneOffsets[1] || 0)));
    var cam = computeCameraAndCursor(screenElapsed, String(active.shot || '').toLowerCase());
    cam.zoom = Math.max(cam.zoom, 1.0 + 0.08 * (local / Math.max(1, dur)));
    var vw = vidW * cam.zoom, vh = vidH * cam.zoom;
    var ox = Math.max(vidW - vw, Math.min(0, vidW * 0.5 - vw * cam.fx));
    var oy = Math.max(vidH - vh, Math.min(0, vidH * 0.5 - vh * cam.fy));
    if (splitVid.readyState >= 2) {
      ctx.drawImage(splitVid, vidX + ox, vidY + oy, vw, vh);
    }
    drawSpotlight(vidX, vidY, vidW, vidH, ox, oy, vw, vh, cam.spot, accent);
    if (cam.hasEvents) {
      drawCursor(vidX + ox + vw * cam.curX, vidY + oy + vh * cam.curY, cam.clickProg, accent);
    }
    ctx.restore();

    ctx.strokeStyle = fg;
    ctx.lineWidth = 2.5;
    rr(ctx, vidX, vidY, vidW, vidH, 6);
    ctx.stroke();
  }

  // Right/Left Kinetic Editorial Copy Column
  var splitScale = CFG.W / 1280;
  var cy = vidY + 18;
  var eyebrow = String(active.eyebrow || active.role || '').toUpperCase();
  if (eyebrow) {
    ctx.font = fontStr(Math.round(13 * splitScale), Math.max(700, D.bodyWeight || 700), 'body');
    var ew = ctx.measureText(eyebrow).width + 24 * splitScale;
    var pillH = Math.round(28 * splitScale);
    ctx.fillStyle = accent;
    rr(ctx, copyX, cy, ew, pillH, smallRadius());
    ctx.fill();
    ctx.fillStyle = isDarkColor(accent) ? '#ffffff' : '#0b0b0c';
    ctx.textAlign = 'left';
    ctx.fillText(eyebrow, copyX + 12 * splitScale, cy + pillH * 0.68);
    cy += pillH + Math.round(44 * splitScale);
  }

  var headline = upperCopy(active.headline || active.text);
  var hSize = Math.round(46 * splitScale);
  if (CFG.W >= 1920) hSize = Math.max(72, hSize);
  setTracking();
  ctx.font = fontStr(hSize, D.displayWeight || 900, 'display');
  ctx.fillStyle = fg;
  ctx.textAlign = 'left';
  var hLines = wrap(ctx, headline, copyW).slice(0, 4);
  for (var i = 0; i < hLines.length; i++) {
    var hlP = easeOut(pace((local - 0.06 - i * 0.07) / 0.38));
    if (hlP > 0.01) {
      ctx.save();
      ctx.globalAlpha = enter * hlP;
      ctx.fillText(hLines[i], copyX + (1 - hlP) * 18, cy + (1 - hlP) * hSize * 0.28);
      ctx.restore();
    }
    cy += hSize * 1.16;
  }
  resetTracking();

  // Animated checklist bullets
  var bullets = Array.isArray(active.bullets) ? active.bullets : [];
  cy += 16;
  for (var b = 0; b < bullets.length; b++) {
    var bAppear = easeOut(Math.min(1, Math.max(0, (local - (0.3 + b * 0.4)) * 2.5)));
    if (bAppear <= 0.02) continue;
    ctx.save();
    ctx.globalAlpha = bAppear;
    var by = cy + (1 - bAppear) * 14;
    ctx.fillStyle = theme.surface || '#ffffff';
    ctx.strokeStyle = fg;
    ctx.lineWidth = D.cardStyle === 'brutal' ? 2.5 : 1.5;
    rr(ctx, copyX, by, copyW, 44, smallRadius());
    ctx.fill();
    ctx.stroke();

    var bulletBox = (D.cardStyle === 'brutal' || D.cardStyle === 'sharp' || D.cardStyle === 'terminal');
    var checkB = easeEmphasis(Math.min(1, Math.max(0, (local - (0.36 + b * 0.4)) * 3.4)));
    ctx.save();
    ctx.translate(copyX + 22, by + 22);
    ctx.scale(0.55 + 0.45 * checkB, 0.55 + 0.45 * checkB);
    ctx.fillStyle = accent;
    if (bulletBox) ctx.fillRect(-10, -10, 20, 20);
    else { ctx.beginPath(); ctx.arc(0, 0, 11, 0, Math.PI * 2); ctx.fill(); }
    ctx.fillStyle = isDarkColor(accent) ? '#ffffff' : '#0b0b0c';
    ctx.font = fontStr(13, 800, 'body');
    ctx.textAlign = 'center';
    ctx.fillText('✓', 0, 5);
    ctx.restore();

    ctx.fillStyle = fg;
    ctx.font = fontStr(17, 700, 'body');
    ctx.textAlign = 'left';
    ctx.fillText(String(bullets[b]), copyX + 44, by + 28);
    ctx.restore();
    cy += 56;
  }
  ctx.restore();

  // Bottom clean caption
  var cap = activeCueFor(idx, local, dur, active.text, 5);
  drawCaption(cap.text, cap.wIdx, theme, isLand, cap.wPhase, cap.age);

  // Subtle top progress hairline
  if (CFG.frame !== 'cinema' && CFG.frame !== 'print') {
    ctx.fillStyle = 'rgba(0,0,0,0.08)';
    ctx.fillRect(0, CFG.H - 4, CFG.W, 4);
    ctx.fillStyle = accent;
    ctx.fillRect(0, CFG.H - 4, CFG.W * Math.min(1, elapsed / Math.max(0.1, total)), 4);
  }
}

function drawDemoCard(active, idx, local, dur, elapsed){
  var isIntro = idx === 0;
  var isOutro = idx === CFG.scenes.length - 1 && CFG.scenes.length > 2;
  var theme = CFG.activeTheme || themeById(active.themeId);
  var isLand = CFG.W > CFG.H;
  var shotKind = String(active.shot || '').toLowerCase();
  var sceneVid = customVids[idx] || screenVid;
  if ((CFG.layout === 'split' || shotKind === 'split') && isLand && sceneVid && !isIntro && !isOutro && shotKind !== 'full-bleed-ui' && shotKind !== 'device-frame') {
    drawSplitScene(active, idx, local, dur, elapsed, theme, isLand);
    return;
  }
  drawBackdrop(theme);

  var isUiShot = shotKind === 'full-bleed-ui' || shotKind === 'zoom-to-element' || shotKind === 'cursor-follow' || shotKind === 'device-frame' || shotKind === 'split' || Boolean(customVids[idx]);
  if (!sceneVid || shotKind === 'kinetic-headline' || (isOutro && !isUiShot) || (isIntro && !isUiShot)) {
    drawTitleCard(active, isOutro, local, theme, isLand);
  } else {
    var frameMode = shotKind === 'full-bleed-ui' ? 'none' : (shotKind === 'device-frame' ? 'browser' : (CFG.frame || 'clean'));
    var firstShotSplit = String((CFG.scenes[0] && CFG.scenes[0].shot) || '').toLowerCase();
    var introUiSplit = firstShotSplit === 'full-bleed-ui' || firstShotSplit === 'zoom-to-element' || firstShotSplit === 'cursor-follow' || firstShotSplit === 'device-frame' || firstShotSplit === 'split';
    var screenElapsed = Math.max(0, elapsed - (introUiSplit ? 0 : (sceneOffsets[1] || 0)));
    var cam = computeCameraAndCursor(screenElapsed, shotKind);
    if (shotKind === 'zoom-to-element') {
      var zEase = easeInOut(Math.min(1, local / Math.max(0.6, dur * 0.45)));
      if (cam.spot || cam.zoom > 1.02) {
        cam.zoom = Math.min(1.24, Math.max(cam.zoom, 1 + 0.18 * zEase));
      } else {
        cam.zoom = 1 + 0.10 * zEase;
        cam.fx = 0.48;
        cam.fy = 0.45;
      }
    } else if (shotKind === 'cursor-follow') {
      var cEase = easeInOut(Math.min(1, local / Math.max(0.5, dur * 0.4)));
      cam.zoom = Math.min(1.16, Math.max(cam.zoom, 1 + 0.12 * cEase));
    } else if (shotKind === 'full-bleed-ui') {
      cam.zoom = 1.0;
      cam.fx = 0.5;
      cam.fy = 0.5;
    } else {
      cam.zoom = Math.max(cam.zoom, 1.02 + 0.08 * (local / Math.max(1, dur)));
    }
    var vidAspect = (sceneVid.videoWidth || 1280) / Math.max(1, sceneVid.videoHeight || 720);

    var winX, topY, drawW, drawH, barH = 0, radius = 0;

    if (frameMode === 'none') {
      // Full-bleed raw recording, no frame or window chrome
      drawW = CFG.W;
      drawH = drawW / vidAspect;
      if (drawH > CFG.H) { drawH = CFG.H; drawW = drawH * vidAspect; }
      winX = (CFG.W - drawW) / 2;
      topY = (CFG.H - drawH) / 2;
    } else {
      var isCinema = frameMode === 'cinema';
      var padX = isLand ? CFG.W * 0.055 : CFG.W * 0.045;
      topY = isCinema ? CFG.H * 0.095 : (isLand ? CFG.H * 0.055 : CFG.H * 0.11);
      if (isCinema && !isLand) topY = CFG.H * 0.085;
      var winW = CFG.W - padX * 2;
      if (frameMode === 'brutal') winW = CFG.W - padX * 1.4;
      barH = frameMode === 'browser' ? (isLand ? 32 : 36) : 0;
      radius = frameMode === 'minimal' ? 4 : (frameMode === 'brutal' || frameMode === 'cinema' || frameMode === 'print') ? (frameMode === 'brutal' ? 0 : 2) : frameMode === 'terminal' ? 4 : 10;
      var bottomReserve = CFG.captionStyle === 'off'
        ? (isCinema ? CFG.H * 0.075 : (isLand ? CFG.H * 0.06 : CFG.H * 0.08))
        : (isCinema ? CFG.H * 0.19 : (isLand ? CFG.H * 0.18 : CFG.H * 0.22));
      var maxVidH = CFG.H - topY - bottomReserve - barH;
      drawW = winW;
      drawH = drawW / vidAspect;
      if (drawH > maxVidH) { drawH = maxVidH; drawW = drawH * vidAspect; }
      winX = (CFG.W - drawW) / 2;
      var winH = drawH + barH;

      if (frameMode === 'clean' || frameMode === 'browser' || frameMode === 'cinema' || frameMode === 'print' || frameMode === 'terminal') {
        ctx.save();
        ctx.shadowColor = isDarkColor(theme.bg) ? 'rgba(0,0,0,0.55)' : 'rgba(20,20,20,0.14)';
        ctx.shadowBlur = frameMode === 'cinema' ? 44 : 32;
        ctx.shadowOffsetY = frameMode === 'cinema' ? 16 : 12;
        ctx.fillStyle = theme.surface || theme.bg;
        rr(ctx, winX, topY, drawW, winH, radius);
        ctx.fill();
        ctx.restore();
      } else if (frameMode === 'brutal') {
        ctx.fillStyle = theme.accent || '#ff4d00';
        ctx.fillRect(winX + 12, topY + 12, drawW, winH);
        ctx.fillStyle = theme.surface || theme.bg;
        ctx.fillRect(winX, topY, drawW, winH);
        ctx.strokeStyle = theme.fg; ctx.lineWidth = 4;
        ctx.strokeRect(winX, topY, drawW, winH);
      }
    }

    ctx.save();
    rr(ctx, winX, topY, drawW, drawH + barH, radius);
    ctx.clip();

    if (frameMode === 'browser' && barH > 0) {
      ctx.fillStyle = isDarkColor(theme.bg) ? '#1f1f27' : '#eceae3';
      ctx.fillRect(winX, topY, drawW, barH);
      ctx.fillStyle = theme.muted;
      ctx.font = '500 13px "Segoe UI", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(CFG.appUrl || 'localhost', winX + drawW/2, topY + barH/2 + 4.5);
    }

    ctx.save();
    ctx.beginPath();
    ctx.rect(winX, topY + barH, drawW, drawH);
    ctx.clip();
    ctx.fillStyle = theme.surface || '#111114';
    ctx.fillRect(winX, topY + barH, drawW, drawH);
    var vw = drawW * cam.zoom, vh = drawH * cam.zoom;
    var ox = Math.max(drawW - vw, Math.min(0, drawW * 0.5 - vw * cam.fx));
    var oy = Math.max(drawH - vh, Math.min(0, drawH * 0.5 - vh * cam.fy));
    if (sceneVid.readyState >= 2) {
      ctx.drawImage(sceneVid, winX + ox, topY + barH + oy, vw, vh);
    }
    drawSpotlight(winX, topY + barH, drawW, drawH, ox, oy, vw, vh, cam.spot, theme.accent);
    if (cam.hasEvents) {
      var cx = winX + ox + vw * cam.curX;
      var cy = topY + barH + oy + vh * cam.curY;
      drawCursor(cx, cy, cam.clickProg, theme.accent);
    }
    if (dur > 0.5) {
      var barW = Math.max(8, drawW * Math.min(1, local / dur));
      ctx.fillStyle = theme.accent || '#3b82f6';
      ctx.globalAlpha = 0.45;
      ctx.fillRect(winX, topY + barH + drawH - 3, barW, 3);
      ctx.globalAlpha = 1;
    }
    ctx.restore();
    ctx.restore();

    if (frameMode !== 'none' && frameMode !== 'brutal') {
      ctx.strokeStyle = frameMode === 'terminal' ? (theme.accent || theme.border) : (theme.border || 'rgba(128,128,128,0.22)');
      ctx.lineWidth = frameMode === 'terminal' ? 2 : (frameMode === 'print' ? 1.5 : 1);
      rr(ctx, winX, topY, drawW, drawH + barH, radius);
      ctx.stroke();
      if (frameMode === 'print') {
        ctx.fillStyle = theme.accent || '#111111';
        ctx.fillRect(winX, topY, 64, 4);
      }
    }

    if (CFG.badge) {
      ctx.save();
      ctx.fillStyle = theme.accent;
      ctx.font = '700 12px "Segoe UI", system-ui, sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText(String(active.role || ''), CFG.W - (isLand ? CFG.W * 0.055 : CFG.W * 0.045), 30);
      ctx.restore();
    }

    var capD = activeCueFor(idx, local, dur, active.text, isLand ? 5 : 4);
    drawCaption(capD.text, capD.wIdx, theme, isLand, capD.wPhase, capD.age);
  }

  if (CFG.frame !== 'none' && CFG.frame !== 'cinema' && CFG.frame !== 'print' && CFG.frame !== 'brutal') {
    ctx.fillStyle = isDarkColor(theme.bg) ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.08)';
    ctx.fillRect(0, CFG.H - 3, CFG.W, 3);
    ctx.fillStyle = theme.accent;
    ctx.fillRect(0, CFG.H - 3, CFG.W * Math.min(1, elapsed / Math.max(0.1, total)), 3);
  }
}

function drawCarriedMotif(elapsed, totalSec, accent){
  if (!CFG.carryMotif && CFG.layout !== 'split') return;
  var p = Math.min(1, Math.max(0, elapsed / Math.max(0.1, totalSec)));
  var mx = 40 + p * (CFG.W - 80);
  var my = CFG.H - 18;
  ctx.save();
  ctx.fillStyle = accent;
  ctx.beginPath();
  ctx.arc(mx, my, 4.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawPageShot(active, idx, local, dur, elapsed, theme){
  var img = customImgs[idx];
  var W = CFG.W, H = CFG.H;
  ctx.save();
  ctx.fillStyle = theme.bg || '#0b0b0c';
  ctx.fillRect(0, 0, W, H);
  var iw = img.naturalWidth || W, ih = img.naturalHeight || H;
  var p = Math.max(0, Math.min(1, local / Math.max(0.2, dur)));
  var sp = String(active.pageMotion || active.shot || 'page-zoom').toLowerCase();
  var pe = easeInOut(p);
  var heightAtWidth = ih * (W / iw);
  var isTall = heightAtWidth > H * 1.03;
  var imgAspect = iw / Math.max(1, ih);
  var vidAspect = W / H;
  var dx, dy, drawW, drawH;
  if (sp === 'page-scroll' && isTall) {
    var zoomS = 1.02 + 0.012 * pe;
    drawW = W * zoomS;
    drawH = heightAtWidth * zoomS;
    dx = -(drawW - W) / 2;
    dy = -Math.max(0, drawH - H) * pe;
  } else {
    var startZoom, endZoom, sFx = 0.5, eFx = 0.5, sFy = 0.45, eFy = 0.45;
    if (sp === 'page-hero') { startZoom = 1.06; endZoom = 1.01; sFy = 0.36; eFy = 0.44; }
    else if (sp === 'page-pan') { startZoom = 1.06; endZoom = 1.06; sFx = (idx % 2) ? 0.44 : 0.56; eFx = (idx % 2) ? 0.56 : 0.44; sFy = eFy = 0.46; }
    else if (sp === 'page-scroll') { startZoom = 1.03; endZoom = 1.06; sFy = 0.25; eFy = isTall ? 0.62 : 0.55; }
    else { startZoom = 1.02; endZoom = 1.10; sFy = 0.36; eFy = 0.48; }
    var zoom = startZoom + (endZoom - startZoom) * pe;
    var fx = sFx + (eFx - sFx) * pe;
    var fy = sFy + (eFy - sFy) * pe;
    if (imgAspect > vidAspect * 1.02) {
      // wide section capture: keep the full width readable, crop only soft vertical overflow
      drawW = W * zoom;
      drawH = (ih * W / iw) * zoom;
      dx = -(drawW - W) / 2;
      dy = drawH > H ? -(drawH - H) * fy : (H - drawH) / 2;
    } else if (isTall && sp !== 'page-zoom') {
      // keep tall pages filling the width so typography stays crisp edge to edge
      drawW = W * zoom;
      drawH = heightAtWidth * zoom;
      dx = -(drawW - W) / 2;
      dy = -Math.max(0, drawH - H) * Math.min(1, fy + 0.15 * pe);
    } else {
      var scale = Math.max(W / iw, H / ih) * zoom;
      drawW = iw * scale;
      drawH = ih * scale;
      dx = -(drawW - W) * fx;
      dy = -(drawH - H) * fy;
    }
  }
  try { ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high'; } catch(e) {}
  ctx.drawImage(img, dx, dy, drawW, drawH);
  ctx.restore();

  var cs = CFG.captionStyle || 'clean';
  if (cs !== 'off' && cs !== 'none') {
    var g = ctx.createLinearGradient(0, H * 0.8, 0, H);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(0.6, 'rgba(0,0,0,0.12)');
    g.addColorStop(1, 'rgba(0,0,0,0.32)');
    ctx.save();
    ctx.fillStyle = g;
    ctx.fillRect(0, H * 0.8, W, H * 0.2);
    ctx.restore();
  }
  var isLand = W > H;
  var cue = activeCueFor(idx, local, dur, active.text, isLand ? 5 : 4);
  drawCaption(cue.text, cue.wIdx, theme, isLand, cue.wPhase, cue.age);

  ctx.save();
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  ctx.fillRect(0, H - 3, W, 3);
  ctx.fillStyle = theme.accent || '#ff5a2a';
  ctx.fillRect(0, H - 3, W * Math.min(1, elapsed / Math.max(0.1, total)), 3);
  ctx.restore();
}

function drawAt(elapsed){
  var active=CFG.scenes[CFG.scenes.length-1], sceneStart=0, activeIdx=CFG.scenes.length-1;
  for(var i=0;i<CFG.scenes.length;i++){
    var start = sceneOffsets[i] || 0;
    var d = sceneDurations[i] || est(CFG.scenes[i].text);
    if(elapsed < start + d || i === CFG.scenes.length - 1){ active = CFG.scenes[i]; sceneStart = start; activeIdx = i; break; }
  }
  var dur = sceneDurations[activeIdx] || est(active.text);
  var local = Math.max(0, elapsed - sceneStart);
  NOW = elapsed; SCENE_LOCAL = local; SCENE_DUR = dur;

  var transKind = active.transition || CFG.defaultTransition || (D && D.transition) || 'halftone';
  var transP = (dur - local < 0.4 && dur > 0.8) ? easeInOut(1 - (dur - local) / 0.4) : 0;
  var transColor = active.accentColor || (CFG.activeTheme && CFG.activeTheme.accent) || '#111111';
  var prevScene = activeIdx > 0 ? CFG.scenes[activeIdx - 1] : null;
  var prevColor = prevScene ? (prevScene.accentColor || (CFG.activeTheme && CFG.activeTheme.accent) || '#111111') : transColor;
  var sceneTheme = (active.themeId && active.themeId !== 'editorial-light' && CFG.activeTheme && CFG.activeTheme.id === 'editorial-light')
    ? themeById(active.themeId)
    : (CFG.activeTheme || themeById(active.themeId));

  var activePageImg = customImgs[activeIdx];
  if (activePageImg && activePageImg.complete && activePageImg.naturalWidth > 0) {
    applySceneCamera(local, dur);
    if (transKind === 'pan-slide' && transP > 0) {
      // Slide the outgoing page shot instead of covering it with a full-frame color block.
      ctx.save();
      ctx.translate(-transP * CFG.W * 0.07, 0);
      drawPageShot(active, activeIdx, local, dur, elapsed, sceneTheme);
      ctx.restore();
      ctx.save();
      ctx.fillStyle = transColor;
      ctx.fillRect(CFG.W * (1 - transP), 0, CFG.W * transP * 0.02 + 2, CFG.H);
      ctx.restore();
    } else {
      drawPageShot(active, activeIdx, local, dur, elapsed, sceneTheme);
    }
    restoreSceneCamera();
    drawAtmosphere(sceneTheme, 0.85);
    if (transP > 0 && transKind !== 'pan-slide') drawTransitionOverlay(transKind, transP, transColor);
    drawEntryFlash(sceneTheme, local);
    drawIncomingTransition(activeIdx, local, transKind, prevColor);
    drawWatermark(sceneTheme);
    return;
  }

  if (CFG.screenVideoUrl) {
    applySceneCamera(local, dur);
    if (transKind === 'zoom-morph' && transP > 0) {
      ctx.save();
      var zm = 1 + 0.12 * transP;
      ctx.translate(CFG.W / 2, CFG.H / 2);
      ctx.scale(zm, zm);
      ctx.translate(-CFG.W / 2, -CFG.H / 2);
      drawDemoCard(active, activeIdx, local, dur, elapsed);
      ctx.restore();
    } else if (transKind === 'pan-slide' && transP > 0) {
      ctx.save();
      ctx.translate(-transP * CFG.W * 0.14, 0);
      drawDemoCard(active, activeIdx, local, dur, elapsed);
      ctx.restore();
    } else {
      drawDemoCard(active, activeIdx, local, dur, elapsed);
    }
    restoreSceneCamera();
    drawAtmosphere(sceneTheme, 0.85);
    if (transP > 0 && transKind !== 'zoom-morph' && transKind !== 'pan-slide') {
      drawTransitionOverlay(transKind, transP, transColor);
    }
    drawEntryFlash(sceneTheme, local);
    drawIncomingTransition(activeIdx, local, transKind, prevColor);
    drawFrameOverlay(sceneTheme);
    drawWatermark(sceneTheme);
    drawCarriedMotif(elapsed, total, transColor);
    return;
  }

  var theme = sceneTheme;
  var isLand = CFG.W > CFG.H;
  if (active.visualType) {
    applySceneCamera(local, dur);
    drawBackdrop(theme);
    var enterP = easeOut(pace(local / 0.36));
    var liftY = (1 - enterP) * 16;
    var grammar = String(active.stageGrammar || (D && D.stageGrammar) || 'full-bleed-editorial').toLowerCase();
    var cLayout = String(active.cardLayout || (isLand && active.headline && activeIdx % 2 === 1 ? 'split-left' : 'center')).toLowerCase();
    var accent = active.accentColor || theme.accent;
    ctx.save();
    ctx.globalAlpha = enterP;

    if (grammar === 'cli-workbench' && isLand) {
      // Full-bleed developer workstation: top status strip + 2-pane split (no centered floating box)
      ctx.fillStyle = theme.surface || '#0d1a13';
      ctx.fillRect(0, 0, CFG.W, 48);
      ctx.fillStyle = accent;
      ctx.fillRect(0, 47, CFG.W, 2);
      ctx.font = fontStr(12, 700, 'mono');
      ctx.textAlign = 'left';
      ctx.fillStyle = accent;
      ctx.fillText('SCENE 0' + (activeIdx + 1) + ' // ' + String(active.eyebrow || active.role || 'CLI').toUpperCase(), 36, 30);
      ctx.textAlign = 'right';
      ctx.fillStyle = theme.muted || theme.fg;
      ctx.fillText(String(active.visualType).toUpperCase() + ' · DETERMINISTIC', CFG.W - 36, 30);

      if (cLayout === 'split-left' || cLayout === 'split-right') {
        var cLeft = cLayout === 'split-left';
        var paneCopyX = cLeft ? 48 : CFG.W * 0.62;
        var paneCopyW = CFG.W * 0.33;
        var paneVisX = cLeft ? CFG.W * 0.42 : 48;
        var paneVisW = CFG.W * 0.54;
        ctx.textAlign = 'left';
        ctx.fillStyle = theme.fg;
        ctx.font = fontStr(Math.round(CFG.H * 0.056), D.displayWeight || 800, 'display');
        var wLines = wrap(ctx, String(active.headline || ''), paneCopyW).slice(0, 3);
        for (var wl = 0; wl < wLines.length; wl++) {
          ctx.fillText(wLines[wl], paneCopyX, 150 + wl * 52 + liftY);
        }
        var wBullets = Array.isArray(active.bullets) ? active.bullets.slice(0, 3) : [];
        ctx.font = fontStr(17, 500, 'mono');
        for (var wb = 0; wb < wBullets.length; wb++) {
          ctx.fillStyle = accent;
          ctx.fillText('>', paneCopyX, 340 + wb * 40 + liftY);
          ctx.fillStyle = theme.muted || theme.fg;
          ctx.fillText(String(wBullets[wb]), paneCopyX + 20, 340 + wb * 40 + liftY);
        }
        drawRichVisualCard(active, local, dur, theme, paneVisX, 92 + liftY, paneVisW, CFG.H - 220, { hideShell: true, hideHeadline: true });
      } else {
        if (active.headline && String(active.visualType).toLowerCase() !== 'text-mask') {
          ctx.textAlign = 'left';
          ctx.fillStyle = theme.fg;
          ctx.font = fontStr(Math.round(CFG.H * 0.05), D.displayWeight || 800, 'display');
          ctx.fillText(String(active.headline).slice(0, 56), 48, 114 + liftY);
        }
        drawRichVisualCard(active, local, dur, theme, 48, 142 + liftY, CFG.W - 96, CFG.H - 266, { hideShell: true, hideHeadline: true });
      }
    } else if (grammar === 'bento-tiles' && isLand) {
      // Multi-tile asymmetric bento grid: primary visual tile + side metric/notes tile
      var mainW = CFG.W * 0.60;
      var sideW = CFG.W * 0.27;
      var tileH = CFG.H * 0.62;
      var tileY = CFG.H * 0.14 + liftY;
      var mainLeft = activeIdx % 2 === 0;
      var mainX = mainLeft ? CFG.W * 0.055 : CFG.W * 0.345;
      var sideX = mainLeft ? CFG.W * 0.675 : CFG.W * 0.055;
      drawRichVisualCard(active, local, dur, theme, mainX, tileY, mainW, tileH, { hideHeadline: true });

      // Side top info tile (never repeat the same headline if main tile is text-mask)
      drawCardShell(sideX, tileY, sideW, tileH * 0.56, theme, accent, false);
      ctx.textAlign = 'left';
      ctx.fillStyle = accent;
      ctx.font = fontStr(Math.max(12, Math.round(CFG.H * 0.018)), 700, 'mono');
      ctx.fillText('0' + (activeIdx + 1) + ' · ' + String(active.step || active.eyebrow || active.role || 'MODULE').toUpperCase(), sideX + 22, tileY + 34);
      ctx.fillStyle = theme.fg;
      ctx.font = fontStr(Math.max(18, Math.round(CFG.H * 0.030)), D.bodyWeight || 600, 'body');
      var isMainMask = ['terminal', 'diagram', 'stat', 'checklist', 'compare'].indexOf(String(active.visualType || '').toLowerCase()) === -1;
      var sideCopy = isMainMask ? String(active.goal || active.text || '') : String(active.headline || active.text || '');
      var bHead = wrap(ctx, sideCopy, sideW - 44).slice(0, 4);
      for (var bh = 0; bh < bHead.length; bh++) {
        ctx.fillText(bHead[bh], sideX + 22, tileY + 74 + bh * Math.round(CFG.H * 0.038));
      }

      // Side bottom bullets/evidence tile (never invent placeholder bullets)
      var botY = tileY + tileH * 0.60;
      var botH = tileH * 0.40;
      drawCardShell(sideX, botY, sideW, botH, theme, accent, false);
      var evLabel = active.evidence && active.evidence.source ? String(active.evidence.source) : '';
      if (evLabel.indexOf('brief.idea:') === 0) evLabel = evLabel.slice('brief.idea:'.length).trim();
      var bItems = Array.isArray(active.bullets) && active.bullets.length
        ? active.bullets.slice(0, 3)
        : (evLabel ? [String(active.role || 'Scene'), evLabel] : [String(active.role || 'Scene')]);
      ctx.font = fontStr(Math.max(14, Math.round(CFG.H * 0.02)), 600, 'body');
      for (var bi2 = 0; bi2 < bItems.length; bi2++) {
        ctx.fillStyle = accent;
        ctx.fillText('•', sideX + 20, botY + 38 + bi2 * 34);
        ctx.fillStyle = theme.fg;
        var bText = String(bItems[bi2]);
        var bFs = Math.max(14, Math.round(CFG.H * 0.02));
        ctx.font = fontStr(bFs, 600, 'body');
        while (ctx.measureText(bText).width > sideW - 58 && bFs > 11) { bFs--; ctx.font = fontStr(bFs, 600, 'body'); }
        ctx.fillText(bText, sideX + 40, botY + 38 + bi2 * 34);
      }
    } else if (grammar === 'cinema-stage' && isLand) {
      // Widescreen cinema stage with letterbox bars & lower-left chapter plate
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, CFG.W, 46);
      ctx.fillRect(0, CFG.H - 46, CFG.W, 46);
      drawRichVisualCard(active, local, dur, theme, CFG.W * 0.07, 72 + liftY, CFG.W * 0.86, CFG.H * 0.56, { hideShell: true, hideHeadline: true });
      if (active.headline) {
        ctx.textAlign = 'left';
        ctx.fillStyle = accent;
        ctx.font = fontStr(13, 700, 'mono');
        ctx.fillText('0' + (activeIdx + 1) + ' — ' + String(active.eyebrow || active.role || '').toUpperCase(), CFG.W * 0.07, CFG.H * 0.72 + liftY);
        ctx.fillStyle = theme.fg;
        ctx.font = fontStr(Math.round(CFG.H * 0.044), D.displayWeight || 800, 'display');
        ctx.fillText(String(active.headline).slice(0, 52), CFG.W * 0.07, CFG.H * 0.77 + liftY);
      }
    } else {
      // full-bleed-editorial (default): giant watermark numeral + edge-to-edge split without floating box
      if (isLand) {
        ctx.save();
        ctx.globalAlpha = 0.07;
        ctx.fillStyle = theme.fg;
        ctx.font = fontStr(220, 900, 'display');
        ctx.textAlign = 'left';
        ctx.fillText('0' + (activeIdx + 1), 32, 210);
        ctx.restore();
      }
      var isRichData = ['terminal', 'diagram', 'stat', 'checklist', 'compare'].indexOf(String(active.visualType || '').toLowerCase()) !== -1;
      if (isLand && (cLayout === 'split-left' || cLayout === 'split-right') && active.headline && isRichData) {
        var leftFirst = cLayout === 'split-left';
        var copyX = leftFirst ? CFG.W * 0.065 : CFG.W * 0.60;
        var copyW = CFG.W * 0.33;
        var cardX = leftFirst ? CFG.W * 0.42 : CFG.W * 0.055;
        var cardSW = CFG.W * 0.525;
        var cardSH = CFG.H * 0.64;
        var cardSY = CFG.H * 0.12 + liftY;
        ctx.textAlign = 'left';
        ctx.fillStyle = accent;
        ctx.fillRect(copyX, CFG.H * 0.17 + liftY, 44, 4);
        ctx.font = fontStr(Math.round(CFG.H * 0.022), 700, 'mono');
        ctx.fillText(String(active.step || active.eyebrow || active.role || 'FEATURE').toUpperCase(), copyX, CFG.H * 0.22 + liftY);
        ctx.fillStyle = theme.fg;
        var splitHeadSize = Math.max(48, Math.round(CFG.H * 0.067));
        var splitHeadFit = fitLines(ctx, String(active.headline), copyW, {
          size: splitHeadSize, minSize: 24, maxLines: 3, maxH: CFG.H * 0.29,
          weight: D.displayWeight || 800, kind: 'display', lineHeight: 1.16,
        });
        splitHeadSize = splitHeadFit.size;
        ctx.font = fontStr(splitHeadSize, D.displayWeight || 800, 'display');
        var hLines = splitHeadFit.lines;
        for (var hl = 0; hl < hLines.length; hl++) {
          ctx.fillText(hLines[hl], copyX, CFG.H * 0.295 + hl * splitHeadSize * 1.16 + liftY);
        }
        var sBullets = Array.isArray(active.bullets) ? active.bullets.slice(0, 3) : [];
        ctx.font = fontStr(Math.max(20, Math.round(CFG.H * 0.03)), 500, 'body');
        for (var sb = 0; sb < sBullets.length; sb++) {
          var bApp = easeOut(pace((local - 0.25 - sb * 0.22) * 3));
          ctx.save();
          ctx.globalAlpha = enterP * bApp;
          ctx.fillStyle = accent;
          ctx.fillText('—', copyX, CFG.H * 0.55 + sb * 42 + liftY);
          ctx.fillStyle = theme.muted || theme.fg;
          ctx.fillText(String(sBullets[sb]), copyX + 24, CFG.H * 0.55 + sb * 42 + liftY);
          ctx.restore();
        }
        drawRichVisualCard(active, local, dur, theme, cardX, cardSY, cardSW, cardSH, { hideShell: true, hideHeadline: true });
      } else {
        var hasHeader = Boolean(active.headline && isRichData);
        var cardW = isLand ? CFG.W * 0.86 : CFG.W * 0.88;
        var topY = Math.max(hasHeader ? 112 : 56, (CFG.H - CFG.H * 0.58) / 2 - 4) + liftY;
        var cardH = isLand ? Math.min(CFG.H * 0.58, CFG.H - topY - 96) : CFG.H * 0.46;
        if (hasHeader) {
          ctx.textAlign = 'center';
          var headerSize = Math.max(36, Math.round(isLand ? CFG.H * 0.067 : CFG.W * 0.055));
          var headerFit = fitLines(ctx, String(active.headline), CFG.W * 0.88, {
            size: headerSize, minSize: 14, maxLines: 1, maxH: headerSize * 1.3,
            weight: D.displayWeight || 800, kind: 'display', lineHeight: 1.16,
          });
          var headBaseline = topY - 16;
          ctx.fillStyle = accent;
          ctx.font = fontStr(Math.max(14, Math.round(CFG.H * 0.02)), 700, 'mono');
          ctx.fillText(String(active.step || active.eyebrow || active.role || '').toUpperCase(), CFG.W / 2, headBaseline - headerFit.size - 18);
          ctx.fillStyle = theme.fg;
          ctx.font = fontStr(headerFit.size, D.displayWeight || 800, 'display');
          ctx.fillText(headerFit.lines.join(' '), CFG.W / 2, headBaseline);
        } else if (active.step || active.eyebrow || active.role) {
          ctx.textAlign = 'center';
          ctx.fillStyle = accent;
          ctx.font = fontStr(Math.max(16, Math.round(CFG.H * 0.024)), 700, 'mono');
          ctx.fillText(String(active.step || active.eyebrow || active.role).toUpperCase(), CFG.W / 2, topY - 16);
        }
        drawRichVisualCard(active, local, dur, theme, (CFG.W - cardW) / 2, topY, cardW, cardH, { hideShell: !isRichData, hideHeadline: true });
      }
    }
    ctx.restore();
    var cueV = activeCueFor(activeIdx, local, dur, active.text, isLand ? 5 : 4);
    drawCaption(cueV.text, cueV.wIdx, theme, isLand, cueV.wPhase, cueV.age);
    restoreSceneCamera();
    drawAtmosphere(theme, 0.9);
    if (transP > 0) drawTransitionOverlay(transKind, transP, accent);
    drawEntryFlash(theme, local);
    drawIncomingTransition(activeIdx, local, transKind, prevColor);
    if (grammar !== 'cli-workbench') drawFrameOverlay(theme);
    drawWatermark(theme);
    drawCarriedMotif(elapsed, total, accent);
    return;
  }
  applySceneCamera(local, dur);
  drawBackdrop(theme);
  if (active.imageSeed) drawProceduralArt(active.imageSeed, theme);

  var isRawBlack = (CFG.background === 'none' || theme.id === 'none');
  var fg = (isRawBlack && isDarkColor(theme.fg)) ? '#ffffff' : theme.fg;
  var muted = (isRawBlack && isDarkColor(theme.fg)) ? '#a1a1aa' : theme.muted;
  var padX = isLand ? CFG.W * 0.1 : CFG.W * 0.085;
  var maxW = CFG.W - padX * 2;
  var centerText = D.titleAlign === 'center';
  var textX = centerText ? CFG.W / 2 : padX;

  if (CFG.badge) {
    ctx.fillStyle = muted;
    ctx.font = fontStr(Math.round(CFG.W * 0.02), 600, 'body');
    ctx.textAlign = 'left';
    ctx.fillText(String(active.role || ''), padX, CFG.H * 0.08);
  }

  if (CFG.emojis) {
    ctx.textAlign = 'center';
    ctx.font = Math.round(CFG.W * 0.12) + 'px serif';
    ctx.fillText(emojiFor(active.visual), CFG.W / 2, CFG.H * 0.28);
  }

  var displaySize = Math.round(isLand ? CFG.H * 0.068 : CFG.W * 0.056);
  ctx.fillStyle = fg;
  setTracking();
  ctx.textAlign = centerText ? 'center' : 'left';
  var fallbackFit = fitLines(ctx, upperCopy(active.text), maxW, {
    size: displaySize, minSize: Math.max(18, Math.round(displaySize * 0.42)), maxLines: 5,
    maxH: CFG.H * 0.62, weight: D.displayWeight || 700, kind: 'display', lineHeight: 1.24,
  });
  displaySize = fallbackFit.size;
  var lines = fallbackFit.lines;
  resetTracking();
  var lh = displaySize * 1.24;
  var y = CFG.emojis ? CFG.H * 0.42 : (CFG.H - lines.length * lh) / 2 + displaySize * 0.3;

  drawTitleDecoration(D.decoration || 'rule', padX, y - displaySize - 18, maxW, centerText, theme, displaySize);

  ctx.fillStyle = fg;
  setTracking();
  ctx.font = fontStr(displaySize, D.displayWeight || 700, 'display');
  var yBase = y;
  for (var j=0; j<lines.length; j++){
    var tLineP = easeOut(pace((local - 0.04 - j * 0.085) / 0.42));
    if (tLineP > 0.01) {
      ctx.save();
      ctx.globalAlpha = tLineP;
      ctx.fillText(lines[j], textX, yBase + j * lh + (1 - tLineP) * displaySize * 0.36);
      ctx.restore();
    }
  }
  resetTracking();

  var ch = chunks(active.text, isLand ? 5 : 4);
  var per = dur / Math.max(1, ch.length);
  var idx = Math.min(ch.length - 1, Math.floor(local / per));
  var chunkText = String(ch[idx] || '');
  var cWords = chunkText.split(/\\s+/).filter(Boolean);
  var relC = Math.max(0, Math.min(1, (local - idx * per) / Math.max(0.05, per)));
  var scaledC = relC * Math.max(1, cWords.length);
  var wIdx = Math.min(Math.max(0, cWords.length - 1), Math.floor(scaledC));
  var wPhaseC = Math.max(0, Math.min(1, scaledC - Math.floor(scaledC)));
  drawCaption(chunkText, wIdx, theme, isLand, wPhaseC, Math.max(0, local - idx * per));

  restoreSceneCamera();
  drawAtmosphere(theme, 0.9);
  if (transP > 0) drawTransitionOverlay(transKind, transP, active.accentColor || theme.accent);
  drawEntryFlash(theme, local);
  drawIncomingTransition(activeIdx, local, transKind, prevColor);
  if (CFG.frame !== 'none' && CFG.frame !== 'cinema' && CFG.frame !== 'print') {
    ctx.fillStyle = isDarkColor(theme.bg) ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.08)';
    ctx.fillRect(0, CFG.H - 3, CFG.W, 3);
    ctx.fillStyle = theme.accent;
    ctx.fillRect(0, CFG.H - 3, CFG.W * Math.min(1, elapsed / Math.max(0.1, total)), 3);
  }
  drawFrameOverlay(theme);
  drawWatermark(theme);
}
window.__drawAt = drawAt;

function addSoundDesign(actx, dest, startWhen, totalSec, introEndSec){
  try {
    var endAt = startWhen + totalSec;
    var style = String(CFG.music || 'off').toLowerCase();
    if (style && style !== 'off' && totalSec > 0.2) {
      var safeBpm = Math.max(60, Math.min(200, CFG.bpm || 120));
      var beatSec = 60 / safeBpm;
      var sixteenth = beatSec / 4;
      var seed = (CFG.musicSeed || 0) >>> 0;
      var transpose = (seed % 7) - 3;
      var progs = [[0, -3, 5, 3], [0, 5, 8, 7], [0, -5, 3, 10], [0, 7, 5, -2]];
      var prog = progs[Math.floor(seed / 7) % progs.length];
      var baseRoot = 48 + transpose;
      var rndState = (seed ^ 0x9e3779b9) >>> 0;
      var rnd = function(){ rndState = (Math.imul(rndState, 1664525) + 1013904223) >>> 0; return rndState / 4294967296 * 2 - 1; };
      var mtof = function(m){ return 440 * Math.pow(2, (m - 69) / 12); };
      var tone = function(t, dur, freq, gain, type, attack, decay, sweepTo, vib){
        if (t < startWhen || t >= endAt || dur <= 0) return;
        var o = actx.createOscillator(), g = actx.createGain();
        o.type = type || 'sine';
        o.frequency.setValueAtTime(Math.max(20, freq), t);
        if (sweepTo) o.frequency.exponentialRampToValueAtTime(Math.max(20, sweepTo), t + Math.min(dur, 0.22));
        if (vib) {
          var lfo = actx.createOscillator(); var lg = actx.createGain();
          lfo.frequency.value = 5.2; lg.gain.value = vib;
          lfo.connect(lg); lg.connect(o.frequency);
          lfo.start(t); lfo.stop(Math.min(endAt, t + dur) + 0.05);
        }
        var a = Math.max(0.003, attack || 0.008);
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(gain, t + Math.min(a, Math.max(0.01, dur * 0.5)));
        g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(0.04, dur));
        o.connect(g); g.connect(dest);
        o.start(t); o.stop(Math.min(endAt, t + dur) + 0.06);
      };
      var noise = function(t, dur, gain, decay){
        if (t < startWhen || t >= endAt || dur <= 0) return;
        var len = Math.max(1, Math.floor(actx.sampleRate * dur));
        var buf = actx.createBuffer(1, len, actx.sampleRate);
        var data = buf.getChannelData(0);
        var d = Math.max(0.008, decay || 0.05);
        for (var i = 0; i < len; i++) {
          var tt = i / actx.sampleRate;
          var env = tt < 0.002 ? tt / 0.002 : Math.exp(-(tt - 0.002) / d * 4);
          data[i] = rnd() * env;
        }
        var src = actx.createBufferSource(); src.buffer = buf;
        var g = actx.createGain(); g.gain.value = gain;
        src.connect(g); g.connect(dest);
        src.start(t);
      };
      var chordAt = function(bar, minor){
        var root = baseRoot + prog[((bar % prog.length) + prog.length) % prog.length];
        return { root: root, notes: [root + 12, root + (minor ? 15 : 16), root + 19, root + (minor ? 22 : 23)] };
      };
      var cut = function(off, gain){
        if (off > 0 && off < totalSec) tone(startWhen + off, 0.14, 150, gain, 'triangle', 0.004, 0.11, 48);
      };
      var barSec = beatSec * 4;
      var bars = Math.ceil(totalSec / barSec) + 1;

      if (style === 'ambient') {
        var rootHz = mtof(baseRoot);
        var padGain = actx.createGain();
        padGain.gain.setValueAtTime(0.0001, startWhen);
        padGain.gain.linearRampToValueAtTime(0.03, startWhen + 1.0);
        padGain.gain.setValueAtTime(0.03, Math.max(startWhen + 1.0, endAt - 1.2));
        padGain.gain.linearRampToValueAtTime(0.0001, endAt);
        var lp = actx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 380;
        lp.connect(padGain); padGain.connect(dest);
        [1, 1.5, 2.01, 2.5].forEach(function(mult){
          var osc = actx.createOscillator();
          osc.type = 'sine'; osc.frequency.value = rootHz * mult;
          osc.connect(lp); osc.start(startWhen); osc.stop(endAt + 0.05);
        });
        var scale = [0, 3, 5, 7, 10, 12, 15, 17];
        for (var at = 1.4; at < totalSec - 0.5; at += 2.8) {
          var note = rootHz * 4 * Math.pow(2, scale[Math.floor((rnd() + 1) * 0.5 * scale.length) % scale.length] / 12);
          tone(startWhen + at, 1.6, note, 0.022, 'sine', 0.04, 0.9);
        }
      } else if (style === 'beat') {
        for (var b1 = 0; b1 < bars; b1++) {
          var tb1 = b1 * barSec;
          if (tb1 >= totalSec - 0.05) break;
          var ch1 = chordAt(b1, true);
          for (var q1 = 0; q1 < 4; q1++) {
            var tq1 = tb1 + q1 * beatSec;
            if (tq1 >= totalSec) break;
            if (q1 === 0 || q1 === 2) tone(startWhen + tq1, 0.2, 130, 0.13, 'sine', 0.004, 0.12, 46);
            if (q1 === 1 || q1 === 3) { noise(startWhen + tq1, 0.09, 0.035, 0.055); noise(startWhen + tq1 + beatSec * 0.5, 0.028, 0.013, 0.02); }
            for (var e1 = 0; e1 < 2; e1++) tone(startWhen + tq1 + e1 * beatSec * 0.5, beatSec * 0.42, mtof(ch1.root - 12), 0.04, 'triangle', 0.012, 0.16);
          }
          ch1.notes.slice(0, 3).forEach(function(n, i){
            tone(startWhen + tb1, beatSec * 1.6, mtof(n), 0.026, 'sawtooth', 0.025, 0.55);
            tone(startWhen + tb1 + beatSec * 0.02, beatSec * 1.4, mtof(n + 12), 0.01 * (i + 1), 'triangle', 0.02, 0.4);
          });
        }
        sceneOffsets.slice(1).forEach(function(off){ cut(off, 0.1); });
      } else if (style === 'lofi') {
        var swing = beatSec * 0.58;
        for (var b2 = 0; b2 < bars; b2++) {
          var tb2 = b2 * barSec;
          if (tb2 >= totalSec - 0.05) break;
          var ch2 = chordAt(b2, true);
          ch2.notes.forEach(function(n, i){
            tone(startWhen + tb2 + i * 0.018, beatSec * 3.2, mtof(n), 0.032, 'triangle', 0.06, 0.9, null, 0.6);
            tone(startWhen + tb2 + i * 0.018 + 0.011, beatSec * 3.0, mtof(n), 0.013, 'sine', 0.08, 0.8, null, 0.4);
          });
          for (var q2 = 0; q2 < 4; q2++) {
            var tq2 = tb2 + q2 * beatSec;
            if (tq2 >= totalSec) break;
            if (q2 === 0 || q2 === 2) tone(startWhen + tq2, 0.24, 105, 0.1, 'sine', 0.008, 0.13, 44);
            if (q2 === 1 || q2 === 3) {
              noise(startWhen + tq2, 0.16, 0.03, 0.075);
              tone(startWhen + tq2 + swing, beatSec * 0.45, mtof(ch2.root - 5), 0.03, 'triangle', 0.02, 0.2);
            }
            noise(startWhen + tq2, 0.03, 0.011, 0.018);
            noise(startWhen + tq2 + swing, 0.025, 0.008, 0.015);
          }
        }
        for (var ct = 0.2; ct < totalSec - 0.2; ct += 0.22) noise(startWhen + ct, 0.015, 0.005, 0.006);
        sceneOffsets.slice(1).forEach(function(off){ cut(off, 0.055); });
      } else if (style === 'pulse') {
        var arp = [0, 7, 12, 15, 12, 7, 3, 7];
        for (var b3 = 0; b3 < bars; b3++) {
          var tb3 = b3 * barSec;
          if (tb3 >= totalSec - 0.05) break;
          var ch3 = chordAt(b3, true);
          tone(startWhen + tb3, barSec * 1.05, mtof(ch3.root), 0.016, 'sawtooth', 0.2, 1.4);
          tone(startWhen + tb3, barSec * 1.05, mtof(ch3.notes[1]), 0.012, 'sine', 0.25, 1.2);
          for (var s3 = 0; s3 < 16; s3++) {
            var ts3 = tb3 + s3 * sixteenth;
            if (ts3 >= totalSec) break;
            if (s3 % 4 === 0) tone(startWhen + ts3, 0.18, 120, 0.1, 'sine', 0.004, 0.1, 46);
            if (s3 % 2 === 1) noise(startWhen + ts3, 0.022, 0.011, 0.015);
            if (s3 % 2 === 0) tone(startWhen + ts3, sixteenth * 1.5, mtof(ch3.root + 12 + arp[s3 % arp.length]), 0.021, 'square', 0.006, 0.11);
            if (s3 % 4 === 2) tone(startWhen + ts3, sixteenth * 1.8, mtof(ch3.root), 0.04, 'sawtooth', 0.008, 0.14);
          }
        }
        sceneOffsets.slice(1).forEach(function(off){ cut(off, 0.08); });
      } else if (style === 'cinematic') {
        var lowRoot = mtof(baseRoot - 12);
        [1, 1.5].forEach(function(mult, i){
          var o = actx.createOscillator(), g = actx.createGain();
          o.type = 'sine'; o.frequency.value = lowRoot * mult;
          g.gain.setValueAtTime(0.0001, startWhen);
          g.gain.linearRampToValueAtTime(i ? 0.018 : 0.04, startWhen + 1.4);
          g.gain.setValueAtTime(i ? 0.018 : 0.04, Math.max(startWhen + 1.4, endAt - 1.5));
          g.gain.linearRampToValueAtTime(0.0001, endAt);
          o.connect(g); g.connect(dest); o.start(startWhen); o.stop(endAt + 0.05);
        });
        var cineBar = Math.max(2.4, beatSec * 4);
        var cineBars = Math.ceil(totalSec / cineBar) + 1;
        for (var b4 = 0; b4 < cineBars; b4++) {
          var tb4 = b4 * cineBar;
          if (tb4 >= totalSec - 0.3) break;
          var ch4 = chordAt(b4, true);
          ch4.notes.forEach(function(n, i){
            tone(startWhen + tb4, Math.min(cineBar * 1.15, totalSec - tb4), mtof(n), 0.022, i % 2 ? 'sine' : 'triangle', 0.6, 1.5, null, 2.4);
          });
          if (b4 % 2 === 0) tone(startWhen + tb4, 0.5, 72, 0.11, 'sine', 0.02, 0.32, 38);
        }
        sceneOffsets.slice(1).forEach(function(off){
          if (off > 0 && off < totalSec) {
            tone(startWhen + off, 0.45, 86, 0.1, 'sine', 0.015, 0.3, 36);
            noise(startWhen + off, 0.4, 0.015, 0.18);
          }
        });
        for (var mt = 2.0; mt < totalSec - 1.0; mt += 4.2) {
          tone(startWhen + mt, 1.4, mtof(baseRoot + 24 + prog[Math.floor(mt / 4.2) % prog.length]), 0.016, 'sine', 0.05, 0.8);
        }
      } else if (style === 'chiptune') {
        var chipArp = [0, 4, 7, 12, 7, 4, 0, 7, 3, 7, 10, 12, 10, 7, 3, 0];
        for (var b5 = 0; b5 < bars; b5++) {
          var tb5 = b5 * barSec;
          if (tb5 >= totalSec - 0.05) break;
          var ch5 = chordAt(b5, false);
          for (var s5 = 0; s5 < 16; s5++) {
            var ts5 = tb5 + s5 * sixteenth;
            if (ts5 >= totalSec) break;
            tone(startWhen + ts5, sixteenth * 1.1, mtof(ch5.root + 24 + chipArp[(s5 + b5 * 3) % chipArp.length]), 0.02, 'square', 0.003, 0.045);
            if (s5 % 4 === 0 || s5 % 4 === 2) tone(startWhen + ts5, beatSec * 0.35, mtof(ch5.root - 12), 0.042, 'triangle', 0.004, 0.15);
            if (s5 % 8 === 4) noise(startWhen + ts5, 0.08, 0.028, 0.045);
            if (s5 % 2 === 1) noise(startWhen + ts5, 0.018, 0.009, 0.012);
          }
        }
        sceneOffsets.slice(1).forEach(function(off){ cut(off, 0.075); });
      } else if (style === 'uplift') {
        var pluck = [0, 2, 1, 2, 0, 2, 1, 3];
        for (var b6 = 0; b6 < bars; b6++) {
          var tb6 = b6 * barSec;
          if (tb6 >= totalSec - 0.05) break;
          var ch6 = chordAt(b6, false);
          for (var s6 = 0; s6 < 8; s6++) {
            var ts6 = tb6 + s6 * beatSec * 0.5;
            if (ts6 >= totalSec) break;
            var pn = ch6.notes[pluck[s6] % ch6.notes.length];
            tone(startWhen + ts6, beatSec * 0.75, mtof(pn + 12), 0.026, 'triangle', 0.004, 0.2);
            if (s6 % 2 === 0) tone(startWhen + ts6, beatSec * 0.42, mtof(ch6.root - 12), 0.038, 'sine', 0.01, 0.14);
            if (s6 === 2 || s6 === 6) noise(startWhen + ts6, 0.09, 0.022, 0.045);
            if (s6 % 2 === 1) noise(startWhen + ts6, 0.02, 0.009, 0.015);
            if (s6 === 0 || s6 === 4) tone(startWhen + ts6, 0.16, 118, 0.08, 'sine', 0.004, 0.09, 48);
          }
          tone(startWhen + tb6, barSec * 1.02, mtof(ch6.notes[0]), 0.013, 'sine', 0.15, 1.1);
        }
        sceneOffsets.slice(1).forEach(function(off){ cut(off, 0.06); });
      } else if (style === 'synthwave') {
        var arp7 = [0, 3, 7, 10, 12, 10, 7, 3];
        for (var b7 = 0; b7 < bars; b7++) {
          var tb7 = b7 * barSec;
          if (tb7 >= totalSec - 0.05) break;
          var ch7 = chordAt(b7, true);
          for (var s7 = 0; s7 < 16; s7++) {
            var ts7 = tb7 + s7 * sixteenth;
            if (ts7 >= totalSec) break;
            tone(startWhen + ts7, sixteenth * 1.4, mtof(ch7.notes[0] + 12 + arp7[s7 % arp7.length]), 0.016, 'saw', 0.004, 0.08);
            if (s7 % 2 === 0) tone(startWhen + ts7, beatSec * 0.42, mtof(ch7.root - 24 + (s7 % 4 === 2 ? 7 : 0)), 0.042, 'saw', 0.008, 0.12);
            if (s7 % 8 === 0 || s7 % 8 === 4) tone(startWhen + ts7, 0.16, 120, 0.11, 'sine', 0.003, 0.1, 44);
            if (s7 % 8 === 4) { noise(startWhen + ts7, 0.12, 0.034, 0.07); noise(startWhen + ts7 + 0.01, 0.18, 0.022, 0.09); }
            if (s7 % 2 === 1) noise(startWhen + ts7, 0.018, 0.008, 0.012);
          }
          tone(startWhen + tb7, barSec * 1.02, mtof(ch7.notes[0]), 0.015, 'saw', 0.2, 1.0, null, 2.0);
        }
        sceneOffsets.slice(1).forEach(function(off){ cut(off, 0.1); });
      } else if (style === 'acoustic') {
        var strings8 = [0, 2, 1, 3, 2, 1, 3, 2];
        for (var b8 = 0; b8 < bars; b8++) {
          var tb8 = b8 * barSec;
          if (tb8 >= totalSec - 0.05) break;
          var ch8 = chordAt(b8, false);
          for (var s8 = 0; s8 < 8; s8++) {
            var ts8 = tb8 + s8 * beatSec * 0.5;
            if (ts8 >= totalSec) break;
            var sn8 = ch8.notes[strings8[s8] % ch8.notes.length];
            tone(startWhen + ts8, beatSec * 0.7, mtof(sn8), 0.03, 'triangle', 0.004, 0.26, null, 0.8);
            if (s8 % 2 === 0) tone(startWhen + ts8 + 0.01, beatSec * 0.55, mtof(sn8 + 12), 0.012, 'sine', 0.005, 0.3);
            if (s8 === 0 || s8 === 4) tone(startWhen + ts8, beatSec * 1.6, mtof(ch8.root - 12), 0.038, 'sine', 0.02, 0.5);
          }
          if (b8 % 2 === 0) noise(startWhen + tb8 + beatSec * 3.5, 0.1, 0.016, 0.05);
        }
        sceneOffsets.slice(1).forEach(function(off){ cut(off, 0.06); });
      }
    }
    if (CFG.sfx !== false) {
    (CFG.events || []).forEach(function(ev){
      if (ev.kind !== 'click') return;
      var t = startWhen + introEndSec + ev.time;
      if (t > endAt) return;
      var osc = actx.createOscillator();
      var g = actx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(1180, t);
      osc.frequency.exponentialRampToValueAtTime(420, t + 0.032);
      g.gain.setValueAtTime(0.055, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.035);
      osc.connect(g); g.connect(dest);
      osc.start(t); osc.stop(t + 0.04);
    });
    sceneOffsets.slice(1, -1).forEach(function(off){
      var t = startWhen + off;
      if (t <= startWhen || t >= endAt) return;
      var rStart = Math.max(startWhen, t - 0.28);
      var ro = actx.createOscillator(), rg = actx.createGain();
      ro.type = 'sawtooth';
      ro.frequency.setValueAtTime(160, rStart);
      ro.frequency.exponentialRampToValueAtTime(760, t);
      rg.gain.setValueAtTime(0.0001, rStart);
      rg.gain.exponentialRampToValueAtTime(0.026, Math.max(rStart + 0.02, t - 0.02));
      rg.gain.exponentialRampToValueAtTime(0.0001, t + 0.04);
      ro.connect(rg); rg.connect(dest);
      ro.start(rStart); ro.stop(t + 0.06);
      noise(t, 0.18, 0.03, 0.075);
      var osc = actx.createOscillator();
      var g = actx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(480, t);
      osc.frequency.exponentialRampToValueAtTime(740, t + 0.12);
      g.gain.setValueAtTime(0.035, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
      osc.connect(g); g.connect(dest);
      osc.start(t); osc.stop(t + 0.13);
    });
    if (sceneOffsets.length > 1) {
      var ctaT = startWhen + sceneOffsets[sceneOffsets.length - 1];
      if (ctaT < endAt) {
        var thOsc = actx.createOscillator(), thG = actx.createGain();
        thOsc.type = 'sine';
        thOsc.frequency.setValueAtTime(92, ctaT);
        thOsc.frequency.exponentialRampToValueAtTime(38, ctaT + 0.24);
        thG.gain.setValueAtTime(0.09, ctaT);
        thG.gain.exponentialRampToValueAtTime(0.001, ctaT + 0.28);
        thOsc.connect(thG); thG.connect(dest);
        thOsc.start(ctaT); thOsc.stop(ctaT + 0.3);
        noise(ctaT, 0.22, 0.03, 0.09);
        [523.25, 659.25, 783.99, 1046.5].forEach(function(freq, fi){
          var t = ctaT + fi * 0.05;
          var osc = actx.createOscillator();
          var g = actx.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(freq, t);
          g.gain.setValueAtTime(fi > 1 ? 0.024 : 0.04, t);
          g.gain.exponentialRampToValueAtTime(0.001, t + 0.25 + fi * 0.03);
          osc.connect(g); g.connect(dest);
          osc.start(t); osc.stop(t + 0.3 + fi * 0.03);
        });
      }
    }
    }
  } catch(e) {}
}

window.__start = async function(){
  await preloadMedia();
  var tracks = canvas.captureStream(CFG.fps || 30).getVideoTracks();
  if (CFG.clips && CFG.clips.length){
    try{
      var actx = new (window.AudioContext || window.webkitAudioContext)();
      await actx.resume();
      var decoded = [];
      for (var k=0;k<CFG.clips.length;k++){
        decoded.push(await decodeB64(actx, CFG.clips[k].b64));
      }
      var syncedDurs = CFG.scenes.map(function(s, idx){
        var clipDur = decoded[idx] ? decoded[idx].duration + 0.25 : 0;
        return Math.max(1.5, clipDur || est(s.text));
      });
      recomputeTimings(syncedDurs);
      var dest = actx.createMediaStreamDestination();
      var comp = actx.createDynamicsCompressor();
      comp.threshold.value = -16; comp.knee.value = 10; comp.ratio.value = 2.5; comp.attack.value = 0.005; comp.release.value = 0.16;
      comp.connect(dest);

      var when = actx.currentTime + 0.08;
      for (var k=0;k<decoded.length;k++){
        var src = actx.createBufferSource(); src.buffer = decoded[k]; src.connect(comp);
        src.start(when + (sceneOffsets[k] || 0));
      }
      var firstShotAudio = String((CFG.scenes[0] && CFG.scenes[0].shot) || '').toLowerCase();
      var introIsUiAudio = firstShotAudio === 'full-bleed-ui' || firstShotAudio === 'zoom-to-element' || firstShotAudio === 'cursor-follow' || firstShotAudio === 'device-frame' || firstShotAudio === 'split';
      var introEndAudio = (CFG.screenVideoUrl && sceneOffsets.length > 1 && !introIsUiAudio) ? sceneOffsets[1] : 0;
      addSoundDesign(actx, dest, when, total, introEndAudio);
      if (CFG.musicTrack && CFG.musicTrack.b64) {
        try {
          var mBuf = await decodeB64(actx, CFG.musicTrack.b64);
          var mSrc = actx.createBufferSource();
          mSrc.buffer = mBuf;
          mSrc.loop = true;
          var mGain = actx.createGain();
          mGain.gain.setValueAtTime(0.085, when);
          for (var dk = 0; dk < decoded.length; dk++) {
            var dStart = when + (sceneOffsets[dk] || 0);
            var dEnd = dStart + decoded[dk].duration;
            mGain.gain.linearRampToValueAtTime(0.032, dStart + 0.08);
            mGain.gain.setValueAtTime(0.032, Math.max(dStart + 0.08, dEnd - 0.08));
            mGain.gain.linearRampToValueAtTime(0.085, dEnd + 0.15);
          }
          mGain.gain.linearRampToValueAtTime(0.001, when + total);
          mSrc.connect(mGain); mGain.connect(dest);
          mSrc.start(when); mSrc.stop(when + total + 0.1);
        } catch(e) {}
      }
      tracks = tracks.concat(dest.stream.getAudioTracks());
      window.__audio = true;
    }catch(e){ window.__audio = false; }
  }
  drawAt(0.5);
  var screenStarted = false;
  var firstShotRun = String((CFG.scenes[0] && CFG.scenes[0].shot) || '').toLowerCase();
  var introIsUiRun = firstShotRun === 'full-bleed-ui' || firstShotRun === 'zoom-to-element' || firstShotRun === 'cursor-follow' || firstShotRun === 'device-frame' || firstShotRun === 'split';
  var introEnd = (CFG.screenVideoUrl && sceneOffsets.length > 1 && !introIsUiRun) ? sceneOffsets[1] : 0;
  var stream = new MediaStream(tracks);
  var mime = ['video/webm;codecs=vp9','video/webm'].find(function(m){try{return MediaRecorder.isTypeSupported(m);}catch(e){return false;}});
  var rec = new MediaRecorder(stream,{mimeType:mime,videoBitsPerSecond:8000000});
  var parts=[];
  rec.ondataavailable=function(e){if(e.data.size)parts.push(e.data);};
  rec.onstop=function(){
    var blob=new Blob(parts,{type:mime||'video/webm'});
    var url=URL.createObjectURL(blob);
    var a=document.createElement('a');a.href=url;a.download='video.webm';document.body.appendChild(a);a.click();
    window.__pct=100;window.__done=true;
  };
  var t0=performance.now();
  rec.start(200);
  function frame(){
    var el=(performance.now()-t0)/1000;
    if (screenVid && !screenStarted && el >= introEnd) {
      screenStarted = true;
      try {
        if (Math.abs((screenVid.currentTime || 0) - (CFG.screenStartOffset || 0)) > 0.25) {
          screenVid.currentTime = CFG.screenStartOffset || 0;
        }
        screenVid.play();
      } catch(e) {}
    } else if (screenVid && screenStarted && screenVid.paused && !screenVid.ended && screenVid.readyState >= 2) {
      try { screenVid.play(); } catch(e) {}
    }
    var curSceneIdx = sceneAt(Math.min(el, total)).idx;
    if (customVids[curSceneIdx] && customVids[curSceneIdx].paused && customVids[curSceneIdx].readyState >= 2) {
      try { customVids[curSceneIdx].play(); } catch(e) {}
    }
    drawAt(Math.min(el,total));
    window.__pct=Math.min(100,Math.round(el/Math.max(0.1,total)*100));
    if(el<total){requestAnimationFrame(frame);}else{rec.stop();}
  }
  requestAnimationFrame(frame);
};
drawAt(0.5);
</script></body></html>`
}

export async function launchBrowser() {
  const attempts = [
    ...(process.env.VIDSMITH_BROWSER ? [() => chromium.launch({ headless: true, args: ['--autoplay-policy=no-user-gesture-required'], executablePath: process.env.VIDSMITH_BROWSER })] : []),
    () => chromium.launch({ headless: true, args: ['--autoplay-policy=no-user-gesture-required'] }),
    () => chromium.launch({ headless: true, args: ['--autoplay-policy=no-user-gesture-required'], channel: 'msedge' }),
    () => chromium.launch({ headless: true, args: ['--autoplay-policy=no-user-gesture-required'], channel: 'chrome' }),
    () => chromium.launch({ headless: true, args: ['--autoplay-policy=no-user-gesture-required'], executablePath: 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe' }),
    () => chromium.launch({ headless: true, args: ['--autoplay-policy=no-user-gesture-required'], executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe' }),
  ]
  let lastErr
  for (const attempt of attempts) {
    try { return await attempt() } catch (e) { lastErr = e }
  }
  throw new Error(`No usable browser for rendering. Run "npx playwright install chromium" in the engine folder, or set VIDSMITH_BROWSER to a Chrome/Edge path. (${lastErr?.message || 'unknown error'})`)
}

export async function renderVideo({
  scenes, format, rate = 1, clips = [], events = [],
  screenVideoPath = '', idea = '', appUrl = '', captionStyle = 'clean',
  theme = 'editorial-light', customTheme = null, background = 'solid',
  frame = 'clean', badge = false, emojis = false, music = 'off', bpm = 120, snapToBeat = false, layout = 'default',
  quality = '720p', fps = 30, screenStartOffset = 0, logoDataUrl = '', musicTrack = null,
  design = null, defaultTransition = '', musicSeed = 0,
  accentColor = '', motion = '', grain = 'subtle', vignette = 'subtle', particles = true, watermark = '', sfx = true,
  outVideo, outPreview, outThumbnail, onProgress,
}) {
  const srv = screenVideoPath ? await serveFile(screenVideoPath) : null
  const customSrvs = []
  const customClipUrls = {}
  for (let i = 0; i < (scenes || []).length; i++) {
    const cp = scenes[i]?.customClip
    if (cp && existsSync(cp)) {
      const s = await serveFile(cp)
      customSrvs.push(s)
      customClipUrls[i] = s.url
    }
  }
  const customImageUrls = {}
  for (let i = 0; i < (scenes || []).length; i++) {
    const im = scenes[i]?.customImage
    if (im && existsSync(im)) {
      const s = await serveFile(im)
      customSrvs.push(s)
      customImageUrls[i] = s.url
    }
  }
  const browser = await launchBrowser()
  try {
    const page = await browser.newPage({ viewport: { width: 640, height: 640 } })
    page.setDefaultTimeout(0)
    await page.setContent(pageHtml({
      scenes, format, rate, clips, events,
      screenVideoUrl: srv ? srv.url : '',
      customClipUrls,
      customImageUrls,
      idea, appUrl, captionStyle,
      theme, customTheme, background, frame, badge, emojis, music, bpm, snapToBeat, layout, quality, fps, screenStartOffset, logoDataUrl, musicTrack,
      design, defaultTransition, musicSeed,
      accentColor, motion, grain, vignette, particles, watermark, sfx,
    }), { waitUntil: 'load' })
    await page.waitForTimeout(400)
    await page.evaluate(() => window.__preload()).catch(() => {})

    const totalSec = scenes.reduce((n, s, i) => n + ((clips[i] && clips[i].duration) ? clips[i].duration : estimateSeconds(s.text, rate)), 0)
    if (outThumbnail) {
      await page.evaluate((t) => window.__drawAt(t), Math.min(0.8, totalSec * 0.2))
      await page.waitForTimeout(120)
      await page.locator('canvas').screenshot({ path: outThumbnail })
    }

    if (outPreview) {
      const previewT = Math.min(screenVideoPath ? 4.0 : 1.2, Math.max(0.1, totalSec * 0.4))
      await page.evaluate((t) => window.__drawAt(t), previewT)
      await page.waitForTimeout(150)
      await page.locator('canvas').screenshot({ path: outPreview })
    }

    const downloadPromise = page.waitForEvent('download', { timeout: 600000 })
    await page.evaluate(() => window.__start())

    let done = false
    downloadPromise.then(() => { done = true }).catch(() => { done = true })
    while (!done) {
      const pct = await page.evaluate(() => window.__pct).catch(() => -1)
      if (pct >= 0 && onProgress) onProgress(pct)
      await page.waitForTimeout(2000)
    }
    const download = await downloadPromise
    await download.saveAs(outVideo)
    return outVideo
  } finally {
    await browser.close()
    if (srv) srv.close()
    customSrvs.forEach((s) => s.close())
  }
}

/**
 * Deterministic frame-stepped renderer (zero dropped frames, exact integer-frame timing).
 */
export async function renderVideoDeterministic({
  scenes, format, rate = 1, clips = [], voiceDir = '', events = [],
  idea = '', appUrl = '', captionStyle = 'clean',
  theme = 'editorial-light', customTheme = null, background = 'solid',
  frame = 'clean', badge = false, emojis = false, music = 'off', bpm = 120, snapToBeat = false, layout = 'default',
  quality = '720p', fps = 30, logoDataUrl = '', musicTrack = null,
  design = null, defaultTransition = '', musicSeed = 0,
  accentColor = '', motion = '', grain = 'subtle', vignette = 'subtle', particles = true, watermark = '',
  musicVolume, sfxVolume, sfx = true,
  outMp4, outPreview, outThumbnail, onProgress,
}) {
  const [W, H] = videoSize(format, quality)
  const safeFps = normalizeFps(fps)
  const safeBpm = Math.max(60, Math.min(200, Number(bpm) || 120))
  const beatStep = (60 / safeBpm) * 2
  const snapped = (d) => (snapToBeat ? Math.max(beatStep, Math.ceil(Math.max(0.1, d) / beatStep) * beatStep) : d)
  const sceneDurations = scenes.map((s, i) => snapped((clips[i] && clips[i].duration) ? clips[i].duration : estimateSeconds(s.text, rate)))
  const sceneOffsets = []
  let totalSec = 0
  for (const d of sceneDurations) { sceneOffsets.push(totalSec); totalSec += d }
  const totalFrames = Math.max(1, Math.ceil(totalSec * safeFps))
  const musicWav = music && music !== 'off' ? synthesizeMusicWav({ music, bpm: safeBpm, durationSec: totalSec, sceneOffsets, seed: musicSeed }) : null
  const clickTimes = (events || []).filter((e) => e.kind === 'click').map((e) => (sceneOffsets[1] || 0) + Number(e.time || 0))
  const revealTimes = sceneOffsets.slice(1, -1)
  const ctaTime = sceneOffsets.length > 1 ? sceneOffsets[sceneOffsets.length - 1] : null
  const sfxWav = sfx !== false ? synthesizeSfxEventsWav({ durationSec: totalSec, clicks: clickTimes, reveals: revealTimes, ctaTime }) : null
  const customSrvs = []
  const customClipUrls = {}
  for (let i = 0; i < (scenes || []).length; i++) {
    const cp = scenes[i]?.customClip
    if (cp && existsSync(cp)) {
      const s = await serveFile(cp)
      customSrvs.push(s)
      customClipUrls[i] = s.url
    }
  }
  const customImageUrls = {}
  for (let i = 0; i < (scenes || []).length; i++) {
    const im = scenes[i]?.customImage
    if (im && existsSync(im)) {
      const s = await serveFile(im)
      customSrvs.push(s)
      customImageUrls[i] = s.url
    }
  }
  const browser = await launchBrowser()
  try {
    const page = await browser.newPage({ viewport: { width: W, height: H } })
    page.setDefaultTimeout(0)
    await page.setContent(pageHtml({
      scenes, format, rate, clips, events,
      screenVideoUrl: '',
      customClipUrls,
      customImageUrls,
      idea, appUrl, captionStyle,
      theme, customTheme, background, frame, badge, emojis, music, bpm: safeBpm, snapToBeat, layout, quality, fps: safeFps,
      logoDataUrl, musicTrack,
      design, defaultTransition, musicSeed,
      accentColor, motion, grain, vignette, particles, watermark, sfx,
    }), { waitUntil: 'load' })
    await page.waitForTimeout(300)
    await page.evaluate(() => window.__preload()).catch(() => {})

    if (outThumbnail) {
      await page.evaluate((t) => window.__drawAt(t), Math.min(0.8, totalSec * 0.2))
      await page.locator('canvas').screenshot({ path: outThumbnail })
    }
    if (outPreview) {
      await page.evaluate((t) => window.__drawAt(t), Math.min(1.2, totalSec * 0.4))
      await page.locator('canvas').screenshot({ path: outPreview })
    }

    const canvasLoc = page.locator('canvas')
    let lastPct = -1
    await encodeFramesToMp4({
      fps: safeFps,
      clips,
      voiceDir,
      durationSec: totalSec,
      musicWav,
      musicTrack,
      sfxWav,
      musicVolume,
      sfxVolume,
      sfx,
      outMp4,
      writeFrames: async (pushFrame) => {
        for (let f = 0; f < totalFrames; f++) {
          await page.evaluate((t) => window.__drawAt(t), f / safeFps)
          const jpg = await canvasLoc.screenshot({ type: 'jpeg', quality: 92 })
          await pushFrame(jpg)
          const pct = Math.round(((f + 1) / totalFrames) * 100)
          if (pct !== lastPct && pct % 10 === 0 && onProgress) {
            onProgress(pct)
            lastPct = pct
          }
        }
      },
    })
    return outMp4
  } finally {
    await browser.close()
    customSrvs.forEach((s) => s.close())
  }
}
