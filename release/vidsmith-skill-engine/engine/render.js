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
}) {
  const [W, H] = videoSize(format, quality)
  const resolvedTheme = themeById(theme, customTheme)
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
  if (!chunkStr || CFG.captionStyle === 'off' || CFG.captionStyle === 'none') return;
  var words = chunkStr.split(/\\s+/).filter(Boolean);
  if (!words.length) return;
  var baseSize = Math.round(isLandscape ? CFG.H * 0.038 : CFG.W * 0.038);
  ctx.save();
  ctx.font = '600 ' + baseSize + 'px "Segoe UI", system-ui, sans-serif';
  var spaceW = ctx.measureText(' ').width * 1.1;
  var widths = words.map(function(w){ return ctx.measureText(w).width; });
  var totalW = widths.reduce(function(a,b){ return a + b; }, 0) + spaceW * Math.max(0, words.length - 1);
  var padX = baseSize * 0.7;
  var boxH = baseSize * 1.65;
  var boxY = CFG.H - (isLandscape ? CFG.H * 0.075 : CFG.H * 0.11);

  if (CFG.captionStyle === 'clean') {
    ctx.fillStyle = 'rgba(15, 15, 18, 0.78)';
    rr(ctx, CFG.W/2 - totalW/2 - padX, boxY - boxH*0.72, totalW + padX*2, boxH, 8);
    ctx.fill();
  } else if (CFG.captionStyle === 'minimal') {
    ctx.fillStyle = 'rgba(15, 15, 18, 0.62)';
    rr(ctx, CFG.W/2 - totalW/2 - padX*0.8, boxY - boxH*0.72, totalW + padX*1.6, boxH, 4);
    ctx.fill();
  } else if (CFG.captionStyle === 'neon') {
    ctx.shadowColor = theme.accent;
    ctx.shadowBlur = 16;
  } else {
    // bold
    ctx.font = '800 ' + baseSize + 'px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = 'rgba(14, 14, 18, 0.88)';
    rr(ctx, CFG.W/2 - totalW/2 - padX, boxY - boxH*0.72, totalW + padX*2, boxH, 10);
    ctx.fill();
  }

  var x = CFG.W/2 - totalW/2;
  ctx.textAlign = 'left';
  for (var i=0; i<words.length; i++){
    var isActive = (i === activeWordIdx);
    if (isActive && CFG.captionStyle === 'bold') {
      ctx.fillStyle = theme.accent;
      rr(ctx, x - 5, boxY - baseSize*0.82, widths[i] + 10, baseSize*1.08, 5);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
    } else if (isActive && CFG.captionStyle === 'clean') {
      ctx.fillStyle = '#ffffff';
    } else {
      ctx.fillStyle = CFG.captionStyle === 'clean' ? 'rgba(255,255,255,0.72)' : '#f4f4f5';
    }
    ctx.fillText(words[i], x, boxY);
    x += widths[i] + spaceW;
  }
  ctx.restore();
}

function drawBackdrop(theme){
  if (CFG.background === 'none' || theme.id === 'none') {
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, CFG.W, CFG.H);
    return;
  }
  if (CFG.background === 'subtle-gradient') {
    var dark = isDarkColor(theme.bg);
    var g = ctx.createLinearGradient(0, 0, 0, CFG.H);
    g.addColorStop(0, theme.bg);
    g.addColorStop(1, dark ? '#09090b' : '#eae7df');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, CFG.W, CFG.H);
    return;
  }
  // Default: solid matte surface (no grid, no glow orb)
  ctx.fillStyle = theme.bg;
  ctx.fillRect(0, 0, CFG.W, CFG.H);

  if (CFG.background === 'grid') {
    ctx.save();
    ctx.strokeStyle = isDarkColor(theme.bg) ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.04)';
    ctx.lineWidth = 1;
    var step = 64;
    for (var gx=0; gx<CFG.W; gx+=step){ ctx.beginPath(); ctx.moveTo(gx,0); ctx.lineTo(gx,CFG.H); ctx.stroke(); }
    for (var gy=0; gy<CFG.H; gy+=step){ ctx.beginPath(); ctx.moveTo(0,gy); ctx.lineTo(CFG.W,gy); ctx.stroke(); }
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

function drawTitleCard(active, isOutro, local, theme, isLand){
  var anim = easeOut(Math.min(1, local * 2.4));
  ctx.save();
  ctx.globalAlpha = anim;
  var padX = isLand ? CFG.W * 0.11 : CFG.W * 0.09;
  var maxW = CFG.W - padX * 2;
  var titleSize = isLand ? 50 : 54;

  // Clean editorial left-aligned layout, no pill badge above H1
  var mainCopy = isOutro ? active.text : (CFG.idea || active.text);
  ctx.font = '700 ' + titleSize + 'px "Segoe UI", system-ui, sans-serif';
  var titleLines = wrap(ctx, mainCopy, maxW).slice(0, 3);

  ctx.font = '400 ' + (isLand ? 24 : 28) + 'px "Segoe UI", system-ui, sans-serif';
  var subCopy = !isOutro ? active.text : (CFG.appUrl || '');
  var subLines = subCopy ? wrap(ctx, subCopy, maxW * 0.88).slice(0, 2) : [];

  var totalTextH = titleLines.length * titleSize * 1.2 + (subLines.length ? 28 + subLines.length * 36 : 0);
  var startY = (CFG.H - totalTextH) / 2 + titleSize * 0.4;

  // Single intentional accent rule (48x4px) + optional custom logo
  if (logoImg) {
    ctx.save();
    rr(ctx, padX, startY - titleSize - 68, 48, 48, 10);
    ctx.clip();
    ctx.drawImage(logoImg, padX, startY - titleSize - 68, 48, 48);
    ctx.restore();
  }
  ctx.fillStyle = theme.accent;
  ctx.fillRect(padX, startY - titleSize - 20, 48, 4);

  var isRawBlack = (CFG.background === 'none' || theme.id === 'none');
  var fgColor = (isRawBlack && isDarkColor(theme.fg)) ? '#ffffff' : theme.fg;
  var mutedColor = (isRawBlack && isDarkColor(theme.fg)) ? '#a1a1aa' : theme.muted;

  ctx.textAlign = 'left';
  ctx.fillStyle = fgColor;
  ctx.font = '700 ' + titleSize + 'px "Segoe UI", system-ui, sans-serif';
  var ty = startY;
  for (var j=0; j<titleLines.length; j++){
    ctx.fillText(titleLines[j], padX, ty);
    ty += titleSize * 1.2;
  }

  if (subLines.length) {
    ctx.fillStyle = mutedColor;
    ctx.font = '400 ' + (isLand ? 24 : 28) + 'px "Segoe UI", system-ui, sans-serif';
    var hy = ty + 16;
    for (var h=0; h<subLines.length; h++){
      ctx.fillText(subLines[h], padX, hy);
      hy += (isLand ? 34 : 38);
    }
  }
  ctx.restore();
}

function drawRichVisualCard(active, local, dur, theme, x, y, w, h){
  var vt = String(active.visualType || '').toLowerCase();
  var accent = active.accentColor || theme.accent;
  var fg = theme.fg;
  ctx.save();
  ctx.fillStyle = vt === 'terminal' ? '#111116' : (theme.surface || '#ffffff');
  ctx.strokeStyle = fg;
  ctx.lineWidth = 2;
  rr(ctx, x, y, w, h, 8);
  ctx.fill();
  ctx.stroke();

  if (vt === 'terminal') {
    var termItems = Array.isArray(active.terminalLines) && active.terminalLines.length
      ? active.terminalLines
      : (Array.isArray(active.commands) && active.commands.length ? active.commands : [active.text || 'npm run video']).map(function(c){ return { kind: 'cmd', text: String(c) }; });
    var totalChars = termItems.reduce(function(n, item){ return n + String(item.text).length; }, 0);
    var shownChars = Math.floor(Math.min(1, local / Math.max(1.0, dur * 0.72)) * totalChars);
    ctx.font = '600 17px "JetBrains Mono", Consolas, monospace';
    ctx.textAlign = 'left';
    var cy = y + 44;
    var acc = 0;
    for (var i = 0; i < termItems.length && cy < y + h - 20; i++) {
      var item = termItems[i];
      var line = String(item.text || '');
      var take = Math.max(0, Math.min(line.length, shownChars - acc));
      acc += line.length;
      if (take <= 0 && i > 0) break;
      if (item.kind === 'cmd') {
        ctx.fillStyle = accent;
        ctx.fillText('$', x + 26, cy);
        ctx.fillStyle = '#f4f4f5';
        ctx.fillText(line.slice(0, take) + (take < line.length ? '_' : ''), x + 48, cy);
      } else {
        ctx.fillStyle = item.kind === 'err' ? '#ef4444' : '#a1a1aa';
        ctx.fillText(line.slice(0, take), x + 26, cy);
      }
      cy += 30;
    }
  } else if (vt === 'diagram') {
    var nodes = Array.isArray(active.nodes) && active.nodes.length ? active.nodes.slice(0, 4) : ['Client', 'API', 'Vector DB', 'LLM'];
    var pad = 28;
    var gap = 26;
    var nw = (w - pad * 2 - gap * (nodes.length - 1)) / nodes.length;
    var nh = 88;
    var ny = y + (h - nh) / 2;
    for (var ni = 0; ni < nodes.length; ni++) {
      var appear = easeOut(Math.min(1, Math.max(0, (local - ni * 0.35) * 2.5)));
      if (appear <= 0.02) continue;
      var nx = x + pad + ni * (nw + gap);
      ctx.save();
      ctx.globalAlpha = appear;
      ctx.fillStyle = ni === nodes.length - 1 ? accent : (theme.bg || '#f9fafb');
      ctx.strokeStyle = fg;
      ctx.lineWidth = 2;
      rr(ctx, nx, ny + (1 - appear) * 14, nw, nh, 8);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = ni === nodes.length - 1 ? '#ffffff' : fg;
      ctx.font = '700 17px "Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(String(nodes[ni]), nx + nw / 2, ny + nh / 2 + 6 + (1 - appear) * 14);
      if (ni < nodes.length - 1) {
        ctx.fillStyle = accent;
        ctx.font = '900 22px system-ui, sans-serif';
        ctx.fillText('→', nx + nw + gap / 2, ny + nh / 2 + 7);
      }
      ctx.restore();
    }
  } else if (vt === 'stat') {
    var st = active.stat || { value: 94, suffix: '%', label: active.headline || 'Verified Output' };
    var p = easeOut(Math.min(1, local / Math.max(0.8, dur * 0.55)));
    var val = Math.round((Number(st.value) || 0) * p);
    ctx.textAlign = 'center';
    ctx.fillStyle = accent;
    ctx.font = '900 84px "Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif';
    ctx.fillText(String(st.prefix || '') + val + String(st.suffix || ''), x + w / 2, y + h / 2 + 12);
    ctx.fillStyle = theme.muted || fg;
    ctx.font = '700 22px "Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif';
    ctx.fillText(String(st.label || ''), x + w / 2, y + h / 2 + 58);
  } else if (vt === 'text-mask') {
    var maskLabel = String(active.headline || active.text || 'VIDSMITH').toUpperCase();
    var mCanvas = document.createElement('canvas');
    mCanvas.width = Math.max(1, Math.round(w));
    mCanvas.height = Math.max(1, Math.round(h));
    var mCtx = mCanvas.getContext('2d');
    mCtx.textAlign = 'center';
    mCtx.textBaseline = 'middle';
    var mSize = Math.round(Math.min(w * 0.19, 132));
    mCtx.font = '900 ' + mSize + 'px "Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif';
    var mLines = wrap(mCtx, maskLabel, w * 0.88).slice(0, 2);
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
    ctx.save();
    rr(ctx, x, y, w, h, 8);
    ctx.clip();
    ctx.fillStyle = '#e4e4e7';
    ctx.fillRect(x, y, divX - x, h);
    ctx.fillStyle = accent;
    ctx.fillRect(divX, y, x + w - divX, h);
    ctx.fillStyle = '#111111';
    ctx.font = '800 22px "Plus Jakarta Sans", "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(String(active.beforeLabel || 'BEFORE'), x + 28, y + h / 2 + 8);
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'right';
    ctx.fillText(String(active.afterLabel || 'AFTER'), x + w - 28, y + h / 2 + 8);
    ctx.fillStyle = '#ffffff';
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

function drawSplitScene(active, idx, local, dur, elapsed, theme, isLand){
  var accent = active.accentColor || theme.accent;
  var fg = theme.fg;
  var muted = theme.muted;
  var isIntro = idx === 0;
  var isOutro = idx === CFG.scenes.length - 1 && CFG.scenes.length > 2;

  drawBackdrop(theme);

  if (isIntro || isOutro || !screenVid) {
    drawTitleCard(active, isOutro, local, theme, isLand);
    // Smooth circular iris wipe out at the end of Intro
    if (isIntro && dur - local < 0.35 && dur > 0.8) {
      var wipe = easeInOut(1 - (dur - local) / 0.35);
      ctx.save();
      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.arc(CFG.W / 2, CFG.H / 2, wipe * Math.hypot(CFG.W, CFG.H) * 0.65, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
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
    ctx.font = '800 13px "Segoe UI", system-ui, sans-serif';
    var ew = ctx.measureText(eyebrow).width + 24;
    ctx.fillStyle = accent;
    rr(ctx, copyX, cy, ew, 28, 4);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'left';
    ctx.fillText(eyebrow, copyX + 12, cy + 19);
    cy += 52;
  }

  var headline = active.headline || active.text;
  var hSize = 40;
  ctx.font = '900 ' + hSize + 'px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = fg;
  ctx.textAlign = 'left';
  var hLines = wrap(ctx, headline, copyW).slice(0, 4);
  for (var i = 0; i < hLines.length; i++) {
    ctx.fillText(hLines[i], copyX, cy);
    cy += hSize * 1.18;
  }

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
    ctx.lineWidth = 1.5;
    rr(ctx, copyX, by, copyW, 44, 6);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.arc(copyX + 22, by + 22, 11, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 13px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('✓', copyX + 22, by + 27);

    ctx.fillStyle = fg;
    ctx.font = '700 17px "Segoe UI", system-ui, sans-serif';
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
  ctx.fillStyle = 'rgba(0,0,0,0.08)';
  ctx.fillRect(0, CFG.H - 4, CFG.W, 4);
  ctx.fillStyle = accent;
  ctx.fillRect(0, CFG.H - 4, CFG.W * Math.min(1, elapsed / Math.max(0.1, total)), 4);
}

function drawDemoCard(active, idx, local, dur, elapsed){
  var theme = CFG.activeTheme || themeById(active.themeId);
  var isLand = CFG.W > CFG.H;
  if (CFG.layout === 'split' && isLand) {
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
      var padX = isLand ? CFG.W * 0.055 : CFG.W * 0.045;
      topY = isLand ? CFG.H * 0.055 : CFG.H * 0.11;
      var winW = CFG.W - padX * 2;
      barH = frameMode === 'browser' ? (isLand ? 32 : 36) : 0;
      radius = frameMode === 'minimal' ? 4 : 10;
      var bottomReserve = CFG.captionStyle === 'off' ? (isLand ? CFG.H * 0.06 : CFG.H * 0.08) : (isLand ? CFG.H * 0.18 : CFG.H * 0.22);
      var maxVidH = CFG.H - topY - bottomReserve - barH;
      drawW = winW;
      drawH = drawW / vidAspect;
      if (drawH > maxVidH) { drawH = maxVidH; drawW = drawH * vidAspect; }
      winX = (CFG.W - drawW) / 2;
      var winH = drawH + barH;

      if (frameMode === 'clean' || frameMode === 'browser') {
        ctx.save();
        ctx.shadowColor = isDarkColor(theme.bg) ? 'rgba(0,0,0,0.55)' : 'rgba(20,20,20,0.14)';
        ctx.shadowBlur = 32;
        ctx.shadowOffsetY = 12;
        ctx.fillStyle = theme.surface || theme.bg;
        rr(ctx, winX, topY, drawW, winH, radius);
        ctx.fill();
        ctx.restore();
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

    if (frameMode !== 'none') {
      ctx.strokeStyle = theme.border || 'rgba(128,128,128,0.22)';
      ctx.lineWidth = 1;
      rr(ctx, winX, topY, drawW, drawH + barH, radius);
      ctx.stroke();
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

  if (CFG.frame !== 'none') {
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

  if (CFG.screenVideoUrl) {
    var transP = (dur - local < 0.35 && dur > 0.8) ? easeInOut(1 - (dur - local) / 0.35) : 0;
    if (active.transition === 'zoom-morph' && transP > 0) {
      ctx.save();
      var zm = 1 + 0.12 * transP;
      ctx.translate(CFG.W / 2, CFG.H / 2);
      ctx.scale(zm, zm);
      ctx.translate(-CFG.W / 2, -CFG.H / 2);
      drawDemoCard(active, activeIdx, local, dur, elapsed);
      ctx.restore();
    } else if (active.transition === 'pan-slide' && transP > 0) {
      ctx.save();
      ctx.translate(-transP * CFG.W * 0.14, 0);
      drawDemoCard(active, activeIdx, local, dur, elapsed);
      ctx.restore();
    } else {
      drawDemoCard(active, activeIdx, local, dur, elapsed);
    }
    if (active.transition === 'halftone' && transP > 0) {
      drawHalftoneWipe(transP, active.accentColor || CFG.activeTheme?.accent || '#111111');
    }
    drawCarriedMotif(elapsed, total, active.accentColor || CFG.activeTheme?.accent || '#2563EB');
    return;
  }

  var theme = (active.themeId && active.themeId !== 'editorial-light' && CFG.activeTheme && CFG.activeTheme.id === 'editorial-light')
    ? themeById(active.themeId)
    : (CFG.activeTheme || themeById(active.themeId));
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
    return;
  }
  drawBackdrop(theme);
  if (active.imageSeed) drawProceduralArt(active.imageSeed, theme);

  var isRawBlack = (CFG.background === 'none' || theme.id === 'none');
  var fg = (isRawBlack && isDarkColor(theme.fg)) ? '#ffffff' : theme.fg;
  var muted = (isRawBlack && isDarkColor(theme.fg)) ? '#a1a1aa' : theme.muted;
  var padX = isLand ? CFG.W * 0.1 : CFG.W * 0.085;
  var maxW = CFG.W - padX * 2;

  if (CFG.badge) {
    ctx.fillStyle = muted;
    ctx.font = '600 ' + Math.round(CFG.W * 0.02) + 'px "Segoe UI", system-ui, sans-serif';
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
  ctx.font = '700 ' + displaySize + 'px "Segoe UI", system-ui, sans-serif';
  ctx.textAlign = 'left';
  var lines = wrap(ctx, active.text, maxW).slice(0, 5);
  var lh = displaySize * 1.24;
  var y = CFG.emojis ? CFG.H * 0.42 : (CFG.H - lines.length * lh) / 2 + displaySize * 0.3;

  // Clean accent bar above headline
  ctx.fillStyle = theme.accent;
  ctx.fillRect(padX, y - displaySize - 18, 44, 4);

  ctx.fillStyle = fg;
  for (var j=0; j<lines.length; j++){
    ctx.fillText(lines[j], padX, y);
    y += lh;
  }

  var ch = chunks(active.text, isLand ? 5 : 4);
  var per = dur / Math.max(1, ch.length);
  var idx = Math.min(ch.length - 1, Math.floor(local / per));
  var chunkText = String(ch[idx] || '');
  var cWords = chunkText.split(/\\s+/).filter(Boolean);
  var wIdx = Math.min(cWords.length - 1, Math.floor(((local - idx * per) / Math.max(0.05, per)) * cWords.length));
  drawCaption(chunkText, wIdx, theme, isLand);

  if (CFG.frame !== 'none') {
    ctx.fillStyle = isDarkColor(theme.bg) ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.08)';
    ctx.fillRect(0, CFG.H - 3, CFG.W, 3);
    ctx.fillStyle = theme.accent;
    ctx.fillRect(0, CFG.H - 3, CFG.W * Math.min(1, elapsed / Math.max(0.1, total)), 3);
  }
}
window.__drawAt = drawAt;

function addSoundDesign(actx, dest, startWhen, totalSec, introEndSec){
  try {
    if (CFG.music === 'beat') {
      var beatSec = 60 / Math.max(60, CFG.bpm || 120);
      var chord = [261.63, 329.63, 392.00, 493.88];
      var beatIdx = 0;
      for (var bt = 0; bt < totalSec - 0.1; bt += beatSec * 2) {
        var tBeat = startWhen + bt;
        var freq = chord[beatIdx % chord.length];
        beatIdx++;
        var bOsc = actx.createOscillator();
        var bGain = actx.createGain();
        bOsc.type = 'sine';
        bOsc.frequency.setValueAtTime(freq, tBeat);
        bGain.gain.setValueAtTime(0.001, tBeat);
        bGain.gain.linearRampToValueAtTime(0.035, tBeat + 0.015);
        bGain.gain.exponentialRampToValueAtTime(0.001, tBeat + 0.28);
        bOsc.connect(bGain); bGain.connect(dest);
        bOsc.start(tBeat); bOsc.stop(tBeat + 0.3);
      }
      // Subtle downbeat accent on scene cuts
      sceneOffsets.slice(1).forEach(function(off){
        var tc = startWhen + off;
        var cOsc = actx.createOscillator();
        var cGain = actx.createGain();
        cOsc.type = 'triangle';
        cOsc.frequency.setValueAtTime(140, tc);
        cOsc.frequency.exponentialRampToValueAtTime(55, tc + 0.08);
        cGain.gain.setValueAtTime(0.06, tc);
        cGain.gain.exponentialRampToValueAtTime(0.001, tc + 0.09);
        cOsc.connect(cGain); cGain.connect(dest);
        cOsc.start(tc); cOsc.stop(tc + 0.1);
      });
    }
    if (CFG.music === 'ambient') {
      var padGain = actx.createGain();
      padGain.gain.setValueAtTime(0.001, startWhen);
      padGain.gain.linearRampToValueAtTime(0.032, startWhen + 1.0);
      padGain.gain.setValueAtTime(0.032, Math.max(startWhen + 1.0, startWhen + totalSec - 1.2));
      padGain.gain.linearRampToValueAtTime(0.001, startWhen + totalSec);
      var lp = actx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 380;
      lp.connect(padGain); padGain.connect(dest);
      [130.81, 196.00, 246.94].forEach(function(freq){
        var osc = actx.createOscillator();
        osc.type = 'sine';
        osc.frequency.value = freq;
        osc.connect(lp);
        osc.start(startWhen);
        osc.stop(startWhen + totalSec + 0.1);
      });
    }
    (CFG.events || []).forEach(function(ev){
      var t = startWhen + introEndSec + ev.time;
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
  const musicWav = music && music !== 'off' ? synthesizeMusicWav({ music, bpm: safeBpm, durationSec: totalSec, sceneOffsets }) : null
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
