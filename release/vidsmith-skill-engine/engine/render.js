// Vidsmith renderer — headless Chromium composites scenes, live screen recording,
// cursor & zoom, captions, optional ambient audio, and Web Audio voiceover into video.webm.
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { chromium } from 'playwright'
import { THEMES, estimateSeconds, themeById } from './brain.js'
import { encodeFramesToMp4, synthesizeMusicWav } from './edit.js'

export function videoSize(format, quality = '720p') {
  const hd = String(quality).toLowerCase() === '1080p'
  if (format === '16:9') return hd ? [1920, 1080] : [1280, 720]
  if (format === '1:1') return hd ? [1080, 1080] : [720, 720]
  return hd ? [1080, 1920] : [720, 1280]
}

function serveFile(filePath) {
  return new Promise((resolve, reject) => {
    const srv = createServer(async (req, res) => {
      try {
        const buf = await readFile(filePath)
        const headers = {
          'Content-Type': 'video/webm',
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
      resolve({ url: `http://127.0.0.1:${addr.port}/screen.webm`, close: () => srv.close() })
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
  seed: 0,
}

function pageHtml({
  scenes,
  format,
  rate,
  clips = [],
  events = [],
  screenVideoUrl = '',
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
}) {
  const [W, H] = videoSize(format, quality)
  const resolvedTheme = themeById(theme, customTheme)
  const resolvedDesign = { ...DEFAULT_DESIGN, ...(design || {}) }
  const payload = JSON.stringify({
    scenes,
    W,
    H,
    rate,
    fps: fps === 60 ? 60 : 30,
    themes: THEMES,
    activeTheme: resolvedTheme,
    events,
    screenVideoUrl,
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
function chunks(text,size){size=size||4;var ws=String(text||'').trim().split(/\\s+/).filter(Boolean);if(!ws.length)return [text];var n=Math.max(1,Math.ceil(ws.length/size));var per=Math.ceil(ws.length/n);var out=[];for(var i=0;i<ws.length;i+=per)out.push(ws.slice(i,i+per).join(' '));return out;}
function wrap(ctx,text,maxW){var words=String(text).split(/\\s+/).filter(Boolean);var lines=[];var line='';for(var i=0;i<words.length;i++){var t=line?line+' '+words[i]:words[i];if(ctx.measureText(t).width>maxW&&line){lines.push(line);line=words[i];}else line=t;}if(line)lines.push(line);return lines;}
function rrPath(ctx,x,y,w,h,r){if(r<=0){ctx.rect(x,y,w,h);return;}ctx.moveTo(x+r,y);ctx.arcTo(x+w,y,x+w,y+h,r);ctx.arcTo(x+w,y+h,x,y+h,r);ctx.arcTo(x,y+h,x,y,r);ctx.arcTo(x,y,x+w,y,r);ctx.closePath();}
function rr(ctx,x,y,w,h,r){ctx.beginPath();rrPath(ctx,x,y,w,h,r);}
function easeOut(t){return 1-Math.pow(1-Math.min(1,Math.max(0,t)),3);}
function easeInOut(t){t=Math.min(1,Math.max(0,t));return t<0.5?4*t*t*t:1-Math.pow(-2*t+2,3)/2;}
var D = CFG.design || {};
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

const canvas = document.getElementById('c');
const ctx = canvas.getContext('2d');
let screenVid = null;
let logoImg = null;

function seedNum(s){
  var h = 2166136261;
  var str = String(s || 'vidsmith');
  for (var i=0;i<str.length;i++){ h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return Math.abs(h);
}

function drawProceduralArt(seed, theme){
  var n = seedNum(seed);
  var a = ((n % 360) * Math.PI) / 180;
  var g = ctx.createLinearGradient(0, 0, CFG.W, CFG.H);
  g.addColorStop(0, theme.accent);
  g.addColorStop(0.52, theme.bg);
  g.addColorStop(1, theme.bg);
  ctx.save();
  ctx.globalAlpha = 0.52;
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, CFG.W, CFG.H);
  ctx.globalAlpha = 0.22;
  for (var i=0;i<4;i++){
    var cx = CFG.W * (0.15 + ((n >> (i * 3)) % 70) / 100);
    var cy = CFG.H * (0.15 + ((n >> (i * 4 + 1)) % 70) / 100);
    var rad = Math.max(CFG.W, CFG.H) * (0.16 + (i * 0.07));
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
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + Math.sin(a + l * 0.7) * CFG.W * 0.18, CFG.H);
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
      v.onloadeddata = function(){ screenVid = v; clearTimeout(timer); resolve(); };
      v.onerror = function(){ clearTimeout(timer); resolve(); };
      v.load();
    }));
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
    var wIdx = Math.min(words.length - 1, Math.floor(rel * words.length));
    return { text: cue.text, wIdx: wIdx };
  }
  var ch = chunks(text, maxWords);
  var per = dur / Math.max(1, ch.length);
  var cIdx = Math.min(ch.length - 1, Math.floor(local / per));
  var chunkText = String(ch[cIdx] || '');
  var cWords = chunkText.split(/\\s+/).filter(Boolean);
  var wIdx = Math.min(cWords.length - 1, Math.floor(((local - cIdx * per) / Math.max(0.05, per)) * cWords.length));
  return { text: chunkText, wIdx: wIdx };
}

function drawCaption(chunkStr, activeWordIdx, theme, isLandscape){
  var cs = CFG.captionStyle || 'clean';
  if (!chunkStr || cs === 'off' || cs === 'none') return;
  var words = chunkStr.split(/\\s+/).filter(Boolean);
  if (!words.length) return;
  var capKind = (cs === 'bold' || cs === 'boxed') ? 'display' : 'body';
  var baseSize = Math.round(isLandscape ? CFG.H * 0.038 : CFG.W * 0.038);
  var weight = cs === 'bold' ? Math.max(700, Number(D.displayWeight) || 800)
    : cs === 'boxed' ? Math.max(700, Number(D.displayWeight) || 700)
      : 600;
  ctx.save();
  resetTracking();
  var fontSize = baseSize, spaceW = 0, widths = [], totalW = 0, padX = 0;
  for (var attempt = 0; attempt < 5; attempt++) {
    ctx.font = fontStr(fontSize, weight, capKind);
    spaceW = ctx.measureText(' ').width * 1.15;
    widths = words.map(function(w){ return ctx.measureText(w).width; });
    totalW = widths.reduce(function(a,b){ return a + b; }, 0) + spaceW * Math.max(0, words.length - 1);
    padX = fontSize * (cs === 'boxed' ? 0.85 : 0.7);
    if (totalW + padX * 2 <= CFG.W * 0.92 || fontSize <= 12) break;
    fontSize = Math.max(12, Math.floor(fontSize * 0.9));
  }
  var boxH = fontSize * 1.65;
  var boxY = CFG.H - (isLandscape ? CFG.H * 0.075 : CFG.H * 0.11);
  var rad = (D.cardStyle === 'brutal' || D.cardStyle === 'sharp') ? 0 : (D.cardStyle === 'editorial' ? 3 : (cs === 'minimal' ? 4 : 10));
  var accentInk = isDarkColor(theme.accent) ? '#ffffff' : '#0b0b0c';

  if (cs === 'clean') {
    ctx.fillStyle = 'rgba(15, 15, 18, 0.78)';
    rr(ctx, CFG.W/2 - totalW/2 - padX, boxY - boxH*0.72, totalW + padX*2, boxH, rad);
    ctx.fill();
  } else if (cs === 'minimal') {
    ctx.fillStyle = 'rgba(15, 15, 18, 0.62)';
    rr(ctx, CFG.W/2 - totalW/2 - padX*0.8, boxY - boxH*0.72, totalW + padX*1.6, boxH, rad);
    ctx.fill();
  } else if (cs === 'boxed') {
    ctx.fillStyle = theme.accent;
    rr(ctx, CFG.W/2 - totalW/2 - padX, boxY - boxH*0.72, totalW + padX*2, boxH, rad);
    ctx.fill();
    if (D.cardStyle === 'brutal') {
      ctx.strokeStyle = theme.fg; ctx.lineWidth = 3; ctx.stroke();
    }
  } else if (cs === 'neon') {
    ctx.fillStyle = 'rgba(8, 6, 18, 0.55)';
    rr(ctx, CFG.W/2 - totalW/2 - padX, boxY - boxH*0.72, totalW + padX*2, boxH, rad);
    ctx.fill();
    ctx.shadowColor = theme.accent;
    ctx.shadowBlur = 16;
  } else {
    // bold
    ctx.fillStyle = 'rgba(14, 14, 18, 0.88)';
    rr(ctx, CFG.W/2 - totalW/2 - padX, boxY - boxH*0.72, totalW + padX*2, boxH, rad);
    ctx.fill();
  }

  var x = CFG.W/2 - totalW/2;
  ctx.textAlign = 'left';
  ctx.font = fontStr(fontSize, weight, capKind);
  for (var i=0; i<words.length; i++){
    var isActive = (i === activeWordIdx);
    if (isActive && cs === 'bold') {
      ctx.fillStyle = theme.accent;
      rr(ctx, x - 5, boxY - fontSize*0.82, widths[i] + 10, fontSize*1.08, 5);
      ctx.fill();
      ctx.fillStyle = accentInk;
    } else if (isActive && cs === 'clean') {
      ctx.fillStyle = '#ffffff';
    } else if (cs === 'boxed') {
      if (isActive) {
        ctx.fillStyle = accentInk;
        rr(ctx, x - 5, boxY - fontSize*0.82, widths[i] + 10, fontSize*1.08, 4);
        ctx.fill();
        ctx.fillStyle = theme.accent;
      } else {
        ctx.fillStyle = accentInk;
      }
    } else if (cs === 'neon') {
      ctx.fillStyle = isActive ? '#ffffff' : theme.fg;
    } else if (cs === 'minimal') {
      ctx.fillStyle = isActive ? theme.accent : 'rgba(255,255,255,0.82)';
    } else {
      ctx.fillStyle = cs === 'clean' ? 'rgba(255,255,255,0.72)' : '#f4f4f5';
    }
    ctx.fillText(words[i], x, boxY);
    x += widths[i] + spaceW;
  }
  ctx.restore();
}

function seededRandom(seed){
  var n = (seed || 0) >>> 0;
  return function(){ n = (Math.imul(n, 1664525) + 1013904223) >>> 0; return n / 4294967296; };
}

function drawBackdrop(theme){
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

  if (bg === 'subtle-gradient') {
    var g = ctx.createLinearGradient(0, 0, 0, CFG.H);
    g.addColorStop(0, theme.bg);
    g.addColorStop(1, dark ? '#09090b' : '#eae7df');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, CFG.W, CFG.H);
    return;
  }

  if (bg === 'grid') {
    ctx.save();
    ctx.strokeStyle = dark ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.04)';
    ctx.lineWidth = 1;
    var step = 64;
    for (var gx=0; gx<CFG.W; gx+=step){ ctx.beginPath(); ctx.moveTo(gx,0); ctx.lineTo(gx,CFG.H); ctx.stroke(); }
    for (var gy=0; gy<CFG.H; gy+=step){ ctx.beginPath(); ctx.moveTo(0,gy); ctx.lineTo(CFG.W,gy); ctx.stroke(); }
    ctx.restore();
    return;
  }

  if (bg === 'paper') {
    ctx.save();
    ctx.fillStyle = theme.fg;
    for (var i = 0; i < 260; i++) {
      var px = rnd() * CFG.W, py = rnd() * CFG.H;
      ctx.globalAlpha = 0.025 + rnd() * 0.045;
      ctx.fillRect(px, py, 1 + rnd() * 2, 1 + rnd() * 2);
    }
    ctx.globalAlpha = 1;
    ctx.strokeStyle = dark ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.06)';
    ctx.lineWidth = 1;
    var fy = Math.round(CFG.H * 0.055);
    ctx.beginPath(); ctx.moveTo(0, fy); ctx.lineTo(CFG.W, fy); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, CFG.H - fy); ctx.lineTo(CFG.W, CFG.H - fy); ctx.stroke();
    ctx.restore();
    return;
  }

  if (bg === 'stripes') {
    ctx.save();
    var sw = Math.max(26, CFG.W * 0.022);
    ctx.strokeStyle = theme.fg;
    ctx.globalAlpha = 0.11;
    ctx.lineWidth = Math.max(6, sw * 0.28);
    for (var sx = -CFG.H; sx < CFG.W + CFG.H; sx += sw * 2) {
      ctx.beginPath(); ctx.moveTo(sx, 0); ctx.lineTo(sx + CFG.H * 0.55, CFG.H); ctx.stroke();
    }
    ctx.globalAlpha = 0.16;
    ctx.strokeStyle = theme.accent;
    ctx.lineWidth = Math.max(14, sw * 0.62);
    var ax = -CFG.H * 0.3 + rnd() * 0.2 * CFG.W;
    ctx.beginPath(); ctx.moveTo(ax, 0); ctx.lineTo(ax + CFG.H * 0.55, CFG.H); ctx.stroke();
    ctx.restore();
    return;
  }

  if (bg === 'dots') {
    ctx.save();
    ctx.fillStyle = theme.fg;
    var spacing = Math.max(22, Math.round(CFG.W * 0.026));
    ctx.globalAlpha = 0.14;
    for (var dy = spacing / 2; dy < CFG.H; dy += spacing) {
      for (var dx = spacing / 2; dx < CFG.W; dx += spacing) {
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
    for (var sy = 0; sy < CFG.H; sy += 4) ctx.fillRect(0, sy, CFG.W, 1);
    ctx.globalAlpha = 1;
    var sg = ctx.createLinearGradient(0, 0, 0, CFG.H);
    sg.addColorStop(0, 'rgba(0,0,0,0.28)');
    sg.addColorStop(0.5, 'rgba(0,0,0,0)');
    sg.addColorStop(1, 'rgba(0,0,0,0.32)');
    ctx.fillStyle = sg;
    ctx.fillRect(0, 0, CFG.W, CFG.H);
    ctx.restore();
    return;
  }

  if (bg === 'blueprint') {
    ctx.save();
    var fine = 32;
    ctx.strokeStyle = theme.fg;
    ctx.globalAlpha = 0.06;
    ctx.lineWidth = 1;
    for (var bx = 0; bx < CFG.W; bx += fine) { ctx.beginPath(); ctx.moveTo(bx, 0); ctx.lineTo(bx, CFG.H); ctx.stroke(); }
    for (var by = 0; by < CFG.H; by += fine) { ctx.beginPath(); ctx.moveTo(0, by); ctx.lineTo(CFG.W, by); ctx.stroke(); }
    ctx.globalAlpha = 0.13;
    for (var mx = 0; mx < CFG.W; mx += fine * 4) { ctx.beginPath(); ctx.moveTo(mx, 0); ctx.lineTo(mx, CFG.H); ctx.stroke(); }
    for (var my = 0; my < CFG.H; my += fine * 4) { ctx.beginPath(); ctx.moveTo(0, my); ctx.lineTo(CFG.W, my); ctx.stroke(); }
    ctx.globalAlpha = 0.55;
    ctx.strokeStyle = theme.accent;
    ctx.lineWidth = 1.5;
    var inset = Math.round(Math.min(CFG.W, CFG.H) * 0.035);
    ctx.strokeRect(inset, inset, CFG.W - inset * 2, CFG.H - inset * 2);
    var tick = 16;
    ctx.beginPath();
    ctx.moveTo(inset, inset + tick); ctx.lineTo(inset, inset); ctx.lineTo(inset + tick, inset);
    ctx.moveTo(CFG.W - inset, CFG.H - inset - tick); ctx.lineTo(CFG.W - inset, CFG.H - inset); ctx.lineTo(CFG.W - inset - tick, CFG.H - inset);
    ctx.stroke();
    ctx.restore();
    return;
  }

  if (bg === 'gradient-mesh') {
    ctx.save();
    var blobs = [
      { c: theme.accent, x: 0.12 + rnd() * 0.25, y: 0.12 + rnd() * 0.25, r: 0.62, a: 0.34 },
      { c: theme.muted, x: 0.72 + rnd() * 0.2, y: 0.7 + rnd() * 0.2, r: 0.68, a: 0.24 },
      { c: theme.fg, x: 0.5 + rnd() * 0.2, y: 0.05 + rnd() * 0.12, r: 0.45, a: 0.07 },
    ];
    for (var bi = 0; bi < blobs.length; bi++) {
      var b = blobs[bi];
      var cx = CFG.W * b.x, cy = CFG.H * b.y, rad = Math.max(CFG.W, CFG.H) * b.r;
      var rg = ctx.createRadialGradient(cx, cy, 0, cx, cy, rad);
      ctx.globalAlpha = b.a;
      rg.addColorStop(0, b.c);
      rg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = rg;
      ctx.fillRect(0, 0, CFG.W, CFG.H);
    }
    ctx.restore();
    return;
  }

  if (bg === 'vignette') {
    ctx.save();
    var vg = ctx.createRadialGradient(CFG.W / 2, CFG.H / 2, Math.min(CFG.W, CFG.H) * 0.18, CFG.W / 2, CFG.H / 2, Math.hypot(CFG.W, CFG.H) * 0.62);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, dark ? 'rgba(0,0,0,0.62)' : 'rgba(0,0,0,0.2)');
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, CFG.W, CFG.H);
    ctx.strokeStyle = theme.accent;
    ctx.globalAlpha = 0.3;
    ctx.lineWidth = 1;
    var vi = Math.round(Math.min(CFG.W, CFG.H) * 0.04);
    ctx.strokeRect(vi, vi, CFG.W - vi * 2, CFG.H - vi * 2);
    ctx.restore();
    return;
  }

  if (bg === 'sunburst') {
    ctx.save();
    var ox = rnd() > 0.5 ? CFG.W : 0;
    var oy = CFG.H;
    var rays = 28;
    var maxR = Math.hypot(CFG.W, CFG.H) * 1.15;
    for (var ri = 0; ri < rays; ri++) {
      var a0 = (ri / rays) * Math.PI * 2 + 0.08;
      var a1 = a0 + (Math.PI / rays) * 0.92;
      ctx.fillStyle = ri % 3 === 0 ? theme.accent : theme.fg;
      ctx.globalAlpha = ri % 3 === 0 ? 0.09 : 0.045;
      ctx.beginPath();
      ctx.moveTo(ox, oy);
      ctx.arc(ox, oy, maxR, a0, a1);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
    return;
  }

  if (bg === 'blocks') {
    ctx.save();
    var cols = [theme.accent, theme.muted, theme.fg];
    for (var qi = 0; qi < 3; qi++) {
      var bw = CFG.W * (0.16 + rnd() * 0.16);
      var bh = CFG.H * (0.14 + rnd() * 0.22);
      var qx = rnd() > 0.5 ? CFG.W - bw - CFG.W * 0.03 : CFG.W * 0.03;
      var qy = qi === 2 ? CFG.H - bh - CFG.H * 0.05 : CFG.H * 0.04 + rnd() * CFG.H * 0.16;
      ctx.globalAlpha = qi === 0 ? 0.16 : 0.09;
      ctx.fillStyle = cols[qi];
      ctx.fillRect(qx, qy, bw, bh);
    }
    ctx.globalAlpha = 1;
    ctx.restore();
  }
}

function drawCursor(cx, cy, clickProgress, accent){
  ctx.save();
  ctx.translate(cx, cy);
  if (clickProgress > 0 && clickProgress < 1) {
    ctx.strokeStyle = accent;
    ctx.globalAlpha = 1 - clickProgress;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(0, 0, 8 + clickProgress * 24, 0, Math.PI * 2);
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

function computeCameraAndCursor(screenElapsed){
  var zoom = 1.0, fx = 0.5, fy = 0.5;
  var curX = 0.5, curY = 0.5, clickProg = -1, spot = null;
  var evs = CFG.events || [];
  for (var i=0; i<evs.length; i++){
    var e = evs[i];
    var dt = screenElapsed - e.time;
    if (dt >= -0.7 && dt <= 2.4) {
      var prev = i > 0 ? evs[i - 1] : { nx: 0.5, ny: 0.5 };
      var glide = easeInOut((dt + 0.7) / 0.7);
      curX = prev.nx + (e.nx - prev.nx) * glide;
      curY = prev.ny + (e.ny - prev.ny) * glide;
      if (dt >= 0 && dt <= 0.45) clickProg = dt / 0.45;
      if (e.kind === 'focus' && e.nw && e.nh && dt >= 0 && dt <= 2.2) {
        var sa = Math.min(1, dt * 4) * (dt > 1.8 ? (2.2 - dt) / 0.4 : 1);
        spot = { nx: e.nx, ny: e.ny, nw: e.nw, nh: e.nh, alpha: Math.max(0, sa) };
      }
      var zIn = dt < 0 ? easeInOut((dt + 0.45) / 0.45) : (dt < 1.6 ? 1 : 1 - easeInOut((dt - 1.6) / 0.8));
      var zAmt = Math.max(0, Math.min(1, zIn));
      if (zAmt > 0.01) {
        zoom = 1 + 0.22 * zAmt;
        fx = 0.5 + (e.nx - 0.5) * zAmt;
        fy = 0.5 + (e.ny - 0.5) * zAmt;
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
  var anim = easeOut(Math.min(1, local * 2.4));
  ctx.save();
  ctx.globalAlpha = anim;
  var padX = isLand ? CFG.W * 0.11 : CFG.W * 0.09;
  var maxW = CFG.W - padX * 2;
  var titleSize = isLand ? 52 : 56;
  var isRawBlack = (CFG.background === 'none' || theme.id === 'none');
  var fgColor = (isRawBlack && isDarkColor(theme.fg)) ? '#ffffff' : theme.fg;
  var mutedColor = (isRawBlack && isDarkColor(theme.fg)) ? '#a1a1aa' : theme.muted;
  var alignCenter = D.titleAlign === 'center';
  var anchorX = alignCenter ? CFG.W / 2 : padX;

  var mainCopy = upperCopy(isOutro ? active.text : (CFG.idea || active.text));
  setTracking();
  ctx.font = fontStr(titleSize, D.displayWeight || 700, 'display');
  var titleLines = wrap(ctx, mainCopy, maxW).slice(0, 3);

  ctx.font = fontStr(isLand ? 24 : 28, D.bodyWeight || 500, 'body');
  var subCopy = !isOutro ? active.text : (CFG.appUrl || '');
  var subLines = subCopy ? wrap(ctx, subCopy, maxW * 0.88).slice(0, 2) : [];

  var totalTextH = titleLines.length * titleSize * 1.18 + (subLines.length ? 32 + subLines.length * (isLand ? 34 : 38) : 0);
  var startY = (CFG.H - totalTextH) / 2 + titleSize * 0.38;

  if (logoImg) {
    var logoX = alignCenter ? CFG.W / 2 - 24 : padX;
    var logoY = startY - titleSize - 76;
    ctx.save();
    rr(ctx, logoX, logoY, 48, 48, smallRadius() || 4);
    ctx.clip();
    ctx.drawImage(logoImg, logoX, logoY, 48, 48);
    ctx.restore();
  }
  drawTitleDecoration(D.decoration || 'rule', padX, startY - titleSize - 20, maxW, alignCenter, theme, titleSize);

  ctx.textAlign = alignCenter ? 'center' : 'left';
  ctx.fillStyle = fgColor;
  setTracking();
  ctx.font = fontStr(titleSize, D.displayWeight || 700, 'display');
  var ty = startY;
  for (var j=0; j<titleLines.length; j++){
    ctx.fillText(titleLines[j], anchorX, ty);
    ty += titleSize * 1.18;
  }
  resetTracking();

  if (subLines.length) {
    ctx.fillStyle = mutedColor;
    ctx.font = fontStr(isLand ? 24 : 28, D.bodyWeight || 500, 'body');
    var hy = ty + 14;
    for (var h=0; h<subLines.length; h++){
      ctx.fillText(subLines[h], anchorX, hy);
      hy += (isLand ? 34 : 38);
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
    ctx.shadowColor = theme.accent; ctx.shadowBlur = 28;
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

function drawRichVisualCard(active, local, dur, theme, x, y, w, h){
  var vt = String(active.visualType || '').toLowerCase();
  var accent = active.accentColor || theme.accent;
  var fg = theme.fg;
  var cs = D.cardStyle || 'rounded';
  var isTerminal = vt === 'terminal';
  ctx.save();
  drawCardShell(x, y, w, h, theme, accent, isTerminal);
  var padL = cs === 'sharp' ? 28 : 24;
  if (cs === 'terminal') {
    ctx.fillStyle = theme.muted || fg;
    ctx.font = fontStr(11, 600, 'mono');
    ctx.textAlign = 'left';
    resetTracking();
    ctx.fillText(String(active.role || active.eyebrow || (isTerminal ? 'terminal' : 'card')).toUpperCase(), x + 16, y + 19);
  }

  if (vt === 'terminal') {
    var termItems = Array.isArray(active.terminalLines) && active.terminalLines.length
      ? active.terminalLines
      : (Array.isArray(active.commands) && active.commands.length ? active.commands : [active.text || 'npm run video']).map(function(c){ return { kind: 'cmd', text: String(c) }; });
    var totalChars = termItems.reduce(function(n, item){ return n + String(item.text).length; }, 0);
    var shownChars = Math.floor(Math.min(1, local / Math.max(1.0, dur * 0.72)) * totalChars);
    var termSize = Math.max(13, Math.min(17, Math.round(w / 46)));
    ctx.font = fontStr(termSize, 600, 'mono');
    ctx.textAlign = 'left';
    resetTracking();
    var cy = y + (cs === 'terminal' ? 58 : 47);
    var acc = 0;
    for (var i = 0; i < termItems.length && cy < y + h - 18; i++) {
      var item = termItems[i];
      var line = String(item.text || '');
      var take = Math.max(0, Math.min(line.length, shownChars - acc));
      acc += line.length;
      if (take <= 0 && i > 0) break;
      if (item.kind === 'cmd') {
        ctx.fillStyle = accent;
        ctx.fillText('$', x + padL, cy);
        ctx.fillStyle = '#f2f7f3';
        ctx.fillText(line.slice(0, take) + (take < line.length ? '_' : ''), x + padL + 24, cy);
      } else {
        ctx.fillStyle = item.kind === 'err' ? '#ff5d5d' : '#93a89b';
        ctx.fillText(line.slice(0, take), x + padL, cy);
      }
      cy += termSize + 11;
    }
  } else if (vt === 'diagram') {
    var nodes = Array.isArray(active.nodes) && active.nodes.length ? active.nodes.slice(0, 4) : ['Client', 'API', 'Vector DB', 'LLM'];
    var vertical = w < h * 1.7;
    var nodeR = cs === 'glass' ? 18 : cs === 'paper' ? 8 : cs === 'rounded' ? 8 : cs === 'editorial' ? 2 : 0;
    if (vertical) {
      var vpad = 24, vgap = 18;
      var nh = Math.min(64, (h - vpad * 2 - vgap * (nodes.length - 1)) / nodes.length);
      var nw = w - vpad * 2;
      var totalH = nh * nodes.length + vgap * (nodes.length - 1);
      var y0 = y + (h - totalH) / 2;
      for (var vni = 0; vni < nodes.length; vni++) {
        var vAppear = easeOut(Math.min(1, Math.max(0, (local - vni * 0.35) * 2.5)));
        if (vAppear <= 0.02) continue;
        var ny = y0 + vni * (nh + vgap);
        var nx = x + vpad;
        ctx.save();
        ctx.globalAlpha = vAppear;
        ctx.fillStyle = vni === nodes.length - 1 ? accent : (theme.bg || '#f9fafb');
        ctx.strokeStyle = fg; ctx.lineWidth = 2;
        rr(ctx, nx, ny + (1 - vAppear) * 10, nw, nh, nodeR);
        ctx.fill(); ctx.stroke();
        var vLabel = String(nodes[vni]);
        var vfs = Math.min(17, Math.max(11, Math.round(nh * 0.32)));
        ctx.font = fontStr(vfs, 700, 'body');
        while (ctx.measureText(vLabel).width > nw - 18 && vfs > 10) { vfs--; ctx.font = fontStr(vfs, 700, 'body'); }
        ctx.fillStyle = vni === nodes.length - 1 ? (isDarkColor(accent) ? '#ffffff' : '#0b0b0c') : fg;
        ctx.textAlign = 'center';
        ctx.fillText(vLabel, nx + nw / 2, ny + nh / 2 + vfs * 0.35 + (1 - vAppear) * 10);
        if (vni < nodes.length - 1) {
          ctx.fillStyle = accent;
          ctx.font = fontStr(20, 800, 'body');
          ctx.fillText('↓', x + w / 2, ny + nh + vgap / 2 + 7);
        }
        ctx.restore();
      }
    } else {
      var pad = 26;
      var gap = 22;
      var nwH = (w - pad * 2 - gap * (nodes.length - 1)) / nodes.length;
      var nhH = Math.min(88, h - 80);
      var nyH = y + (h - nhH) / 2;
      for (var ni = 0; ni < nodes.length; ni++) {
        var appear = easeOut(Math.min(1, Math.max(0, (local - ni * 0.35) * 2.5)));
        if (appear <= 0.02) continue;
        var nxH = x + pad + ni * (nwH + gap);
        ctx.save();
        ctx.globalAlpha = appear;
        ctx.fillStyle = ni === nodes.length - 1 ? accent : (theme.bg || '#f9fafb');
        ctx.strokeStyle = fg; ctx.lineWidth = 2;
        rr(ctx, nxH, nyH + (1 - appear) * 14, nwH, nhH, nodeR);
        ctx.fill(); ctx.stroke();
        var hLabel = String(nodes[ni]);
        var hfs = Math.min(16, Math.max(10, Math.round(nwH / 9)));
        ctx.font = fontStr(hfs, 700, 'body');
        while (ctx.measureText(hLabel).width > nwH - 16 && hfs > 9) { hfs--; ctx.font = fontStr(hfs, 700, 'body'); }
        ctx.fillStyle = ni === nodes.length - 1 ? (isDarkColor(accent) ? '#ffffff' : '#0b0b0c') : fg;
        ctx.textAlign = 'center';
        ctx.fillText(hLabel, nxH + nwH / 2, nyH + nhH / 2 + hfs * 0.35 + (1 - appear) * 14);
        if (ni < nodes.length - 1) {
          ctx.fillStyle = accent;
          ctx.font = fontStr(Math.min(22, gap + 2), 800, 'body');
          ctx.fillText('→', nxH + nwH + gap / 2, nyH + nhH / 2 + 7);
        }
        ctx.restore();
      }
    }
  } else if (vt === 'stat') {
    var st = active.stat || { value: 94, suffix: '%', label: active.headline || 'Verified Output' };
    var p = easeOut(Math.min(1, local / Math.max(0.8, dur * 0.55)));
    var val = Math.round((Number(st.value) || 0) * p);
    var statSize = Math.round(Math.min(88, Math.max(36, h * 0.32)));
    ctx.textAlign = 'center';
    ctx.fillStyle = accent;
    setTracking();
    ctx.font = fontStr(statSize, D.displayWeight || 800, 'display');
    ctx.fillText(String(st.prefix || '') + val + String(st.suffix || ''), x + w / 2, y + h / 2 + statSize * 0.08);
    resetTracking();
    ctx.fillStyle = theme.muted || fg;
    ctx.font = fontStr(Math.max(14, Math.min(22, Math.round(h * 0.085))), 700, 'body');
    ctx.fillText(String(st.label || ''), x + w / 2, y + h / 2 + statSize * 0.55 + 16);
  } else if (vt === 'text-mask') {
    var maskLabel = String(active.headline || active.text || 'VIDSMITH').toUpperCase();
    var mCanvas = document.createElement('canvas');
    mCanvas.width = Math.max(1, Math.round(w));
    mCanvas.height = Math.max(1, Math.round(h));
    var mCtx = mCanvas.getContext('2d');
    mCtx.textAlign = 'center';
    mCtx.textBaseline = 'middle';
    try { mCtx.letterSpacing = D.displayTracking || '0px'; } catch(e) {}
    var mSize = Math.round(Math.min(w * 0.17, h * 0.34, 132));
    mCtx.font = fontStr(mSize, D.displayWeight || 900, 'display');
    var mLines = wrap(mCtx, maskLabel, w * 0.86).slice(0, 2);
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
  } else if (vt === 'compare') {
    var split = easeInOut(Math.min(1, local / Math.max(1.0, dur * 0.65)));
    var divX = x + w * (0.25 + 0.5 * split);
    var leftFill = isDarkColor(theme.bg) ? '#26232e' : '#e7e2d8';
    var leftInk = isDarkColor(leftFill) ? '#ffffff' : '#111111';
    var rightInk = isDarkColor(accent) ? '#ffffff' : '#0b0b0c';
    ctx.save();
    rr(ctx, x, y, w, h, cardRadius());
    ctx.clip();
    ctx.fillStyle = leftFill;
    ctx.fillRect(x, y, divX - x, h);
    ctx.fillStyle = accent;
    ctx.fillRect(divX, y, x + w - divX, h);
    ctx.fillStyle = leftInk;
    ctx.font = fontStr(22, D.displayWeight || 800, 'display');
    ctx.textAlign = 'left';
    ctx.fillText(String(active.beforeLabel || 'BEFORE'), x + 28, y + h / 2 + 8);
    ctx.fillStyle = rightInk;
    ctx.textAlign = 'right';
    ctx.fillText(String(active.afterLabel || 'AFTER'), x + w - 28, y + h / 2 + 8);
    ctx.fillStyle = fg;
    ctx.fillRect(divX - 2, y, 4, h);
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
  if (kind === 'halftone') { drawHalftoneWipe(p, color); return; }
  ctx.save();
  if (kind === 'flash') {
    ctx.globalAlpha = Math.min(1, p) * 0.94;
    ctx.fillStyle = '#f7f3e8';
    ctx.fillRect(0, 0, CFG.W, CFG.H);
  } else if (kind === 'zoom-morph') {
    ctx.globalAlpha = Math.pow(p, 1.4) * 0.9;
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, CFG.W, CFG.H);
  } else if (kind === 'wipe') {
    ctx.fillStyle = color;
    var w = CFG.W * p, skew = CFG.H * 0.24;
    ctx.beginPath();
    ctx.moveTo(0, 0); ctx.lineTo(w + skew, 0); ctx.lineTo(w, CFG.H); ctx.lineTo(0, CFG.H);
    ctx.closePath(); ctx.fill();
  } else if (kind === 'pan-slide') {
    ctx.fillStyle = color;
    ctx.fillRect(CFG.W * (1 - p), 0, CFG.W * p, CFG.H);
  } else if (kind === 'shutter') {
    ctx.fillStyle = color;
    var hh = CFG.H * 0.5 * p;
    ctx.fillRect(0, 0, CFG.W, hh);
    ctx.fillRect(0, CFG.H - hh, CFG.W, hh);
  } else if (kind === 'iris') {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.rect(0, 0, CFG.W, CFG.H);
    var hole = (1 - p) * Math.hypot(CFG.W, CFG.H) * 0.62;
    if (hole > 1) ctx.arc(CFG.W / 2, CFG.H / 2, hole, 0, Math.PI * 2, true);
    ctx.fill('evenodd');
  } else if (kind === 'glitch') {
    var rows = 18, rh = CFG.H / rows;
    for (var r = 0; r < rows; r++) {
      var hsh = ((r * 2654435761) >>> 0) % 100 / 100;
      if (hsh > p) continue;
      var shift = (hsh * 2 - 1) * CFG.W * 0.06 * (1 - p + 0.2);
      var x0 = shift > 0 ? 0 : shift;
      ctx.fillStyle = r % 3 === 0 ? color : (r % 3 === 1 ? '#f4efe4' : (isDarkColor(color) ? '#f4efe4' : '#0b0b0c'));
      ctx.globalAlpha = 0.92;
      ctx.fillRect(x0, r * rh, CFG.W + Math.abs(shift) + 1, rh + 1);
    }
  } else {
    ctx.globalAlpha = p * 0.55;
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, CFG.W, CFG.H);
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

  if (isIntro || isOutro || !screenVid) {
    drawTitleCard(active, isOutro, local, theme, isLand);
    return;
  }

  var videoOnLeft = active.side ? (active.side === 'left') : (idx % 2 === 1);
  var enter = easeOut(Math.min(1, local * 2.4));
  var slidePx = (1 - enter) * 44;

  var marginX = CFG.W * 0.05;
  var topY = CFG.H * 0.11;
  var bottomReserve = CFG.captionStyle === 'off' ? CFG.H * 0.08 : CFG.H * 0.15;
  var availH = CFG.H - topY - bottomReserve;
  var vidW = CFG.W * 0.54;
  var vidAspect = (screenVid.videoWidth || 1280) / Math.max(1, screenVid.videoHeight || 720);
  var vidH = vidW / vidAspect;
  if (vidH > availH) { vidH = availH; vidW = vidH * vidAspect; }
  var vidY = topY + (availH - vidH) / 2;

  var copyW = CFG.W * 0.34;
  var vidX = videoOnLeft ? marginX - slidePx : (CFG.W - marginX - vidW + slidePx);
  var copyX = videoOnLeft ? (CFG.W - marginX - copyW + slidePx * 0.6) : (marginX - slidePx * 0.6);

  ctx.save();
  ctx.globalAlpha = enter;
  if (active.visualType) {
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

    var screenElapsed = Math.max(0, elapsed - (sceneOffsets[1] || 0));
    var cam = computeCameraAndCursor(screenElapsed);
    var vw = vidW * cam.zoom, vh = vidH * cam.zoom;
    var ox = Math.max(vidW - vw, Math.min(0, vidW * 0.5 - vw * cam.fx));
    var oy = Math.max(vidH - vh, Math.min(0, vidH * 0.5 - vh * cam.fy));
    if (screenVid.readyState >= 2) {
      ctx.drawImage(screenVid, vidX + ox, vidY + oy, vw, vh);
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
  var cy = vidY + 18;
  var eyebrow = String(active.eyebrow || active.role || '').toUpperCase();
  if (eyebrow) {
    ctx.font = fontStr(13, Math.max(700, D.bodyWeight || 700), 'body');
    var ew = ctx.measureText(eyebrow).width + 24;
    ctx.fillStyle = accent;
    rr(ctx, copyX, cy, ew, 28, smallRadius());
    ctx.fill();
    ctx.fillStyle = isDarkColor(accent) ? '#ffffff' : '#0b0b0c';
    ctx.textAlign = 'left';
    ctx.fillText(eyebrow, copyX + 12, cy + 19);
    cy += 52;
  }

  var headline = upperCopy(active.headline || active.text);
  var hSize = 40;
  setTracking();
  ctx.font = fontStr(hSize, D.displayWeight || 900, 'display');
  ctx.fillStyle = fg;
  ctx.textAlign = 'left';
  var hLines = wrap(ctx, headline, copyW).slice(0, 4);
  for (var i = 0; i < hLines.length; i++) {
    ctx.fillText(hLines[i], copyX, cy);
    cy += hSize * 1.18;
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
    ctx.fillStyle = accent;
    if (bulletBox) ctx.fillRect(copyX + 12, by + 12, 20, 20);
    else { ctx.beginPath(); ctx.arc(copyX + 22, by + 22, 11, 0, Math.PI * 2); ctx.fill(); }
    ctx.fillStyle = isDarkColor(accent) ? '#ffffff' : '#0b0b0c';
    ctx.font = fontStr(13, 800, 'body');
    ctx.textAlign = 'center';
    ctx.fillText('✓', copyX + 22, by + 27);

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
  drawCaption(cap.text, cap.wIdx, theme, isLand);

  // Subtle top progress hairline
  if (CFG.frame !== 'cinema' && CFG.frame !== 'print') {
    ctx.fillStyle = 'rgba(0,0,0,0.08)';
    ctx.fillRect(0, CFG.H - 4, CFG.W, 4);
    ctx.fillStyle = accent;
    ctx.fillRect(0, CFG.H - 4, CFG.W * Math.min(1, elapsed / Math.max(0.1, total)), 4);
  }
}

function drawDemoCard(active, idx, local, dur, elapsed){
  var theme = CFG.activeTheme || themeById(active.themeId);
  var isLand = CFG.W > CFG.H;
  if (CFG.layout === 'split' && isLand && screenVid) {
    drawSplitScene(active, idx, local, dur, elapsed, theme, isLand);
    return;
  }
  drawBackdrop(theme);

  var isIntro = idx === 0;
  var isOutro = idx === CFG.scenes.length - 1 && CFG.scenes.length > 2;

  if ((isIntro || isOutro) || !screenVid) {
    drawTitleCard(active, isOutro, local, theme, isLand);
  } else {
    var frameMode = CFG.frame || 'clean';
    var screenElapsed = Math.max(0, elapsed - (sceneOffsets[1] || 0));
    var cam = computeCameraAndCursor(screenElapsed);
    var vidAspect = (screenVid.videoWidth || 1280) / Math.max(1, screenVid.videoHeight || 720);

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
    if (screenVid.readyState >= 2) {
      ctx.drawImage(screenVid, winX + ox, topY + barH + oy, vw, vh);
    }
    drawSpotlight(winX, topY + barH, drawW, drawH, ox, oy, vw, vh, cam.spot, theme.accent);
    if (cam.hasEvents) {
      var cx = winX + ox + vw * cam.curX;
      var cy = topY + barH + oy + vh * cam.curY;
      drawCursor(cx, cy, cam.clickProg, theme.accent);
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
    drawCaption(capD.text, capD.wIdx, theme, isLand);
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

function drawAt(elapsed){
  var active=CFG.scenes[CFG.scenes.length-1], sceneStart=0, activeIdx=CFG.scenes.length-1;
  for(var i=0;i<CFG.scenes.length;i++){
    var start = sceneOffsets[i] || 0;
    var d = sceneDurations[i] || est(CFG.scenes[i].text);
    if(elapsed < start + d || i === CFG.scenes.length - 1){ active = CFG.scenes[i]; sceneStart = start; activeIdx = i; break; }
  }
  var dur = sceneDurations[activeIdx] || est(active.text);
  var local = Math.max(0, elapsed - sceneStart);

  var transKind = active.transition || CFG.defaultTransition || (D && D.transition) || 'halftone';
  var transP = (dur - local < 0.4 && dur > 0.8) ? easeInOut(1 - (dur - local) / 0.4) : 0;
  var transColor = active.accentColor || (CFG.activeTheme && CFG.activeTheme.accent) || '#111111';
  var sceneTheme = (active.themeId && active.themeId !== 'editorial-light' && CFG.activeTheme && CFG.activeTheme.id === 'editorial-light')
    ? themeById(active.themeId)
    : (CFG.activeTheme || themeById(active.themeId));

  if (CFG.screenVideoUrl) {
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
    if (transP > 0 && transKind !== 'zoom-morph' && transKind !== 'pan-slide') {
      drawTransitionOverlay(transKind, transP, transColor);
    }
    drawFrameOverlay(sceneTheme);
    drawCarriedMotif(elapsed, total, transColor);
    return;
  }

  var theme = sceneTheme;
  var isLand = CFG.W > CFG.H;
  if (active.visualType) {
    drawBackdrop(theme);
    var cardW = isLand ? CFG.W * 0.78 : CFG.W * 0.88;
    var cardH = isLand ? CFG.H * 0.56 : CFG.H * 0.42;
    drawRichVisualCard(active, local, dur, theme, (CFG.W - cardW) / 2, (CFG.H - cardH) / 2 - 20, cardW, cardH);
    var chV = chunks(active.text, isLand ? 5 : 4);
    var perV = dur / Math.max(1, chV.length);
    var idxV = Math.min(chV.length - 1, Math.floor(local / perV));
    var chunkTextV = String(chV[idxV] || '');
    var cWordsV = chunkTextV.split(/\\s+/).filter(Boolean);
    var wIdxV = Math.min(cWordsV.length - 1, Math.floor(((local - idxV * perV) / Math.max(0.05, perV)) * cWordsV.length));
    drawCaption(chunkTextV, wIdxV, theme, isLand);
    if (transP > 0) drawTransitionOverlay(transKind, transP, active.accentColor || theme.accent);
    drawFrameOverlay(theme);
    return;
  }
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
  ctx.font = fontStr(displaySize, D.displayWeight || 700, 'display');
  ctx.textAlign = centerText ? 'center' : 'left';
  var lines = wrap(ctx, upperCopy(active.text), maxW).slice(0, 5);
  resetTracking();
  var lh = displaySize * 1.24;
  var y = CFG.emojis ? CFG.H * 0.42 : (CFG.H - lines.length * lh) / 2 + displaySize * 0.3;

  drawTitleDecoration(D.decoration || 'rule', padX, y - displaySize - 18, maxW, centerText, theme, displaySize);

  ctx.fillStyle = fg;
  setTracking();
  ctx.font = fontStr(displaySize, D.displayWeight || 700, 'display');
  for (var j=0; j<lines.length; j++){
    ctx.fillText(lines[j], textX, y);
    y += lh;
  }
  resetTracking();

  var ch = chunks(active.text, isLand ? 5 : 4);
  var per = dur / Math.max(1, ch.length);
  var idx = Math.min(ch.length - 1, Math.floor(local / per));
  var chunkText = String(ch[idx] || '');
  var cWords = chunkText.split(/\\s+/).filter(Boolean);
  var wIdx = Math.min(cWords.length - 1, Math.floor(((local - idx * per) / Math.max(0.05, per)) * cWords.length));
  drawCaption(chunkText, wIdx, theme, isLand);

  if (transP > 0) drawTransitionOverlay(transKind, transP, active.accentColor || theme.accent);
  if (CFG.frame !== 'none' && CFG.frame !== 'cinema' && CFG.frame !== 'print') {
    ctx.fillStyle = isDarkColor(theme.bg) ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.08)';
    ctx.fillRect(0, CFG.H - 3, CFG.W, 3);
    ctx.fillStyle = theme.accent;
    ctx.fillRect(0, CFG.H - 3, CFG.W * Math.min(1, elapsed / Math.max(0.1, total)), 3);
  }
  drawFrameOverlay(theme);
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
      }
    }
    (CFG.events || []).forEach(function(ev){
      var t = startWhen + introEndSec + ev.time;
      if (t > endAt) return;
      var osc = actx.createOscillator();
      var g = actx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(980, t);
      osc.frequency.exponentialRampToValueAtTime(340, t + 0.04);
      g.gain.setValueAtTime(0.1, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.045);
      osc.connect(g); g.connect(dest);
      osc.start(t); osc.stop(t + 0.055);
    });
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
      var introEndAudio = (CFG.screenVideoUrl && sceneOffsets.length > 1) ? sceneOffsets[1] : 0;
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
  var introEnd = (CFG.screenVideoUrl && sceneOffsets.length > 1) ? sceneOffsets[1] : 0;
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
      try { screenVid.currentTime = CFG.screenStartOffset || 0; screenVid.play(); } catch(e) {}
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
  outVideo, outPreview, outThumbnail, onProgress,
}) {
  const srv = screenVideoPath ? await serveFile(screenVideoPath) : null
  const browser = await launchBrowser()
  try {
    const page = await browser.newPage({ viewport: { width: 640, height: 640 } })
    page.setDefaultTimeout(0)
    await page.setContent(pageHtml({
      scenes, format, rate, clips, events,
      screenVideoUrl: srv ? srv.url : '',
      idea, appUrl, captionStyle,
      theme, customTheme, background, frame, badge, emojis, music, bpm, snapToBeat, layout, quality, fps, screenStartOffset, logoDataUrl, musicTrack,
      design, defaultTransition, musicSeed,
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
  outMp4, outPreview, outThumbnail, onProgress,
}) {
  const [W, H] = videoSize(format, quality)
  const safeBpm = Math.max(60, Math.min(200, Number(bpm) || 120))
  const beatStep = (60 / safeBpm) * 2
  const snapped = (d) => (snapToBeat ? Math.max(beatStep, Math.ceil(Math.max(0.1, d) / beatStep) * beatStep) : d)
  const sceneDurations = scenes.map((s, i) => snapped((clips[i] && clips[i].duration) ? clips[i].duration : estimateSeconds(s.text, rate)))
  const sceneOffsets = []
  let totalSec = 0
  for (const d of sceneDurations) { sceneOffsets.push(totalSec); totalSec += d }
  const totalFrames = Math.max(1, Math.ceil(totalSec * fps))
  const musicWav = music && music !== 'off' ? synthesizeMusicWav({ music, bpm: safeBpm, durationSec: totalSec, sceneOffsets, seed: musicSeed }) : null
  const browser = await launchBrowser()
  try {
    const page = await browser.newPage({ viewport: { width: W, height: H } })
    page.setDefaultTimeout(0)
    await page.setContent(pageHtml({
      scenes, format, rate, clips, events,
      screenVideoUrl: '',
      idea, appUrl, captionStyle,
      theme, customTheme, background, frame, badge, emojis, music, bpm: safeBpm, snapToBeat, layout, quality, fps,
      logoDataUrl, musicTrack,
      design, defaultTransition, musicSeed,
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
      fps,
      clips,
      voiceDir,
      durationSec: totalSec,
      musicWav,
      musicTrack,
      outMp4,
      writeFrames: async (pushFrame) => {
        for (let f = 0; f < totalFrames; f++) {
          await page.evaluate((t) => window.__drawAt(t), f / fps)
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
  }
}
