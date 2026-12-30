// Vidsmith interactive review server — click-to-edit timeline & scene spec exporter.
import { createServer } from 'node:http'
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { copyFile, mkdir, readFile, stat, writeFile } from 'node:fs/promises'
import { basename, extname, join, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { SHOT_TYPES, resolveVoice } from './brain.js'
import { generateClips } from './voice.js'

const MIME = {
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.srt': 'text/plain; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
}

const MAX_BODY_BYTES = 1024 * 1024
const MAX_CLIP_BYTES = 50 * 1024 * 1024

function escapeHtml(s) {
  return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')
}

function resolveTimings(project) {
  const scenes = project?.scenes || []
  const timings = Array.isArray(project?.timings) ? project.timings : []
  let acc = 0
  return scenes.map((s, i) => {
    const t = timings[i]
    if (t && Number.isFinite(Number(t.start))) {
      const start = Math.max(0, Number(t.start))
      const duration = Math.max(0.5, Number(t.duration) || 0)
      acc = start + duration
      return { start, duration }
    }
    const words = String(s.text || '').trim().split(/\s+/).filter(Boolean).length
    const duration = Math.max(1.5, (words / 150) * 60)
    const start = acc
    acc += duration
    return { start, duration }
  })
}

export function buildReviewHtml(project, videoFile = 'video.mp4', renderStatus = '') {
  const safeProject = JSON.parse(JSON.stringify(project || {}))
  const timings = resolveTimings(safeProject)
  safeProject.timings = timings
  const payload = JSON.stringify(safeProject).replace(/</g, '\\u003c')
  const title = escapeHtml(project?.spec?.idea || 'Vidsmith Review')
  const safeVideo = escapeHtml(videoFile)
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title} — Review</title>
<style>
  :root{color-scheme:dark}
  *{box-sizing:border-box}
  body{margin:0;background:#111116;color:#f4f4f5;font-family:system-ui,-apple-system,"Segoe UI",sans-serif;display:grid;grid-template-columns:minmax(0,1.25fr) minmax(320px,.9fr);min-height:100vh}
  .stage{padding:24px;display:flex;flex-direction:column;gap:12px;border-right:1px solid #27272a;min-width:0}
  .stage h2{margin:0;font-size:20px;letter-spacing:-.02em}
  video{width:100%;max-height:76vh;border-radius:12px;background:#000;border:1px solid #27272a}
  .panel{padding:24px;overflow-y:auto;display:flex;flex-direction:column;gap:12px;max-height:100vh}
  .toolbar{display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:space-between}
  .card{background:#18181f;border:1px solid #27272a;border-radius:10px;padding:12px;display:flex;flex-direction:column;gap:8px;cursor:pointer;transition:border-color .15s,background .15s}
  .card:hover{border-color:#3f3f46}
  .card.active{border-color:#2563eb;background:#151a2a}
  .row{display:flex;justify-content:space-between;align-items:center;gap:8px;font-size:12px;color:#a1a1aa}
  textarea,select,input{background:#111116;color:#f4f4f5;border:1px solid #3f3f46;border-radius:7px;padding:8px;font:inherit;width:100%}
  textarea{resize:vertical;min-height:52px}
  button{background:#2563eb;color:#fff;border:0;border-radius:7px;padding:9px 14px;font-weight:700;cursor:pointer;font:inherit}
  button.secondary{background:#27272a;color:#e4e4e7}
  button:disabled{opacity:.55;cursor:wait}
  button:focus-visible,textarea:focus-visible,select:focus-visible{outline:2px solid #60a5fa;outline-offset:2px}
  #status{font-size:13px;color:#10b981;min-height:18px;white-space:pre-wrap}
  .hint{font-size:12px;color:#71717a;line-height:1.45}
  .card-actions{display:flex;flex-wrap:wrap;gap:6px;align-items:center}
  .card-actions button{padding:5px 9px;font-size:12px}
  .card-grid{display:grid;grid-template-columns:1fr 1fr;gap:8px}
  .danger{background:#991b1b;color:#fff}
  @media(max-width:900px){body{grid-template-columns:1fr}.stage{border-right:0;border-bottom:1px solid #27272a}.panel{max-height:none}}
</style></head><body>
<section class="stage">
  <h2>${title}</h2>
  <video id="vid" controls playsinline poster="preview.png" src="${safeVideo}"></video>
  <p class="hint">Click a scene card to seek. Reorder, delete, rewrite, swap shots, upload your own recording, or regenerate a single scene and its voice.</p>
</section>
<aside class="panel">
  <div class="toolbar"><strong>Timeline Scenes</strong><div class="row">
    <button id="save" class="secondary" type="button">Save review-spec.json</button>
    <button id="render" type="button">Save &amp; re-render</button>
  </div></div>
  <div id="status" role="status" aria-live="polite">${escapeHtml(renderStatus)}</div>
  <div id="list"></div>
</aside>
<script>
const PROJ = ${payload};
const SHOT_LIST = ${JSON.stringify(SHOT_TYPES)};
const vid = document.getElementById('vid');
const list = document.getElementById('list');
const statusEl = document.getElementById('status');
const starts = (PROJ.timings || []).map(t => Number(t.start) || 0);
let scenes = (PROJ.scenes || []).map(s => ({ ...s }));
let activeIdx = -1;

function renderCards() {
  list.innerHTML = '';
  scenes.forEach((s, i) => {
    const card = document.createElement('div');
    card.className = 'card' + (i === activeIdx ? ' active' : '');
    card.tabIndex = 0;

    const row = document.createElement('div'); row.className = 'row';
    const label = document.createElement('span'); label.textContent = 'Scene ' + (i+1) + ' · ' + (s.role || 'Point');
    const time = document.createElement('span'); time.textContent = (starts[i] || 0).toFixed(1) + 's';
    row.appendChild(label); row.appendChild(time);

    const actions = document.createElement('div'); actions.className = 'card-actions';
    const upBtn = document.createElement('button'); upBtn.type = 'button'; upBtn.className = 'secondary'; upBtn.textContent = '↑'; upBtn.title = 'Move up'; upBtn.disabled = i === 0;
    upBtn.onclick = () => { const tmp = scenes[i-1]; scenes[i-1] = scenes[i]; scenes[i] = tmp; renderCards(); };
    const dnBtn = document.createElement('button'); dnBtn.type = 'button'; dnBtn.className = 'secondary'; dnBtn.textContent = '↓'; dnBtn.title = 'Move down'; dnBtn.disabled = i === scenes.length - 1;
    dnBtn.onclick = () => { const tmp = scenes[i+1]; scenes[i+1] = scenes[i]; scenes[i] = tmp; renderCards(); };
    const delBtn = document.createElement('button'); delBtn.type = 'button'; delBtn.className = 'danger'; delBtn.textContent = 'Delete'; delBtn.disabled = scenes.length <= 1;
    delBtn.onclick = () => { scenes.splice(i, 1); renderCards(); };
    const regenBtn = document.createElement('button'); regenBtn.type = 'button'; regenBtn.textContent = 'Regenerate scene & voice';
    regenBtn.onclick = () => regenerateScene(i, regenBtn);
    actions.append(upBtn, dnBtn, delBtn, regenBtn);

    const headlineIn = document.createElement('input');
    headlineIn.type = 'text';
    headlineIn.value = s.onScreenText || s.headline || '';
    headlineIn.placeholder = 'On-screen headline';
    headlineIn.setAttribute('aria-label', 'Scene ' + (i+1) + ' headline');
    headlineIn.oninput = () => { scenes[i].onScreenText = headlineIn.value; scenes[i].headline = headlineIn.value; };

    const ta = document.createElement('textarea'); ta.rows = 2; ta.value = s.narration || s.text || '';
    ta.setAttribute('aria-label', 'Scene ' + (i+1) + ' narration');
    ta.oninput = () => { scenes[i].text = ta.value; scenes[i].narration = ta.value; };

    const grid = document.createElement('div'); grid.className = 'card-grid';
    const shotSel = document.createElement('select');
    shotSel.setAttribute('aria-label', 'Scene ' + (i+1) + ' shot');
    SHOT_LIST.forEach(sh => {
      const o = document.createElement('option'); o.value = sh; o.textContent = 'Shot: ' + sh;
      if ((s.shot || 'full-bleed-ui') === sh) o.selected = true;
      shotSel.appendChild(o);
    });
    shotSel.onchange = () => { scenes[i].shot = shotSel.value; };

    const sel = document.createElement('select');
    sel.setAttribute('aria-label', 'Scene ' + (i+1) + ' transition');
    ['none','fade','halftone','zoom-morph','pan-slide'].forEach(tr => {
      const o = document.createElement('option'); o.value = tr; o.textContent = 'Transition: ' + tr;
      if ((s.transition || 'none') === tr) o.selected = true;
      sel.appendChild(o);
    });
    sel.onchange = () => { scenes[i].transition = sel.value === 'none' ? undefined : sel.value; };
    grid.append(shotSel, sel);

    const clipInput = document.createElement('input');
    clipInput.type = 'file';
    clipInput.accept = 'video/mp4,video/webm,.mp4,.webm';
    clipInput.setAttribute('aria-label', 'Replace clip for scene ' + (i+1));
    clipInput.onchange = async () => {
      const f = clipInput.files && clipInput.files[0];
      if (!f) return;
      statusEl.textContent = 'Uploading clip for scene ' + (i+1) + '…';
      const buf = await f.arrayBuffer();
      let bin = '';
      const bytes = new Uint8Array(buf);
      for (let b = 0; b < bytes.length; b++) bin += String.fromCharCode(bytes[b]);
      const res = await fetch('/api/scene/' + i + '/clip', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ filename: f.name, dataBase64: btoa(bin) }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { statusEl.textContent = 'Upload failed: ' + (data.error || res.status); return; }
      scenes[i].customClip = data.clipPath;
      statusEl.textContent = 'Replaced clip for scene ' + (i+1) + ': ' + data.clipPath;
    };

    const seek = () => { vid.currentTime = starts[i] || 0; activeIdx = i; renderCards(); };
    card.onclick = (e) => { if (e.target === card) seek(); };
    card.onkeydown = (e) => { if ((e.key === 'Enter' || e.key === ' ') && e.target === card) { e.preventDefault(); seek(); } };
    card.append(row, actions, headlineIn, ta, grid, clipInput);
    list.appendChild(card);
  });
}
renderCards();

async function regenerateScene(idx, btn) {
  btn.disabled = true;
  statusEl.textContent = 'Regenerating scene ' + (idx+1) + ' and its voice…';
  try {
    const res = await fetch('/api/scene/' + idx + '/regenerate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ scene: scenes[idx] }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || ('HTTP ' + res.status));
    statusEl.textContent = 'Regenerated scene ' + (idx+1) + ' & voice (' + (data.voiceFile || 'ok') + '). Click Save & re-render to update MP4.';
  } catch (e) {
    statusEl.textContent = 'Regenerate failed: ' + e.message;
  } finally {
    btn.disabled = false;
  }
}

async function postSpec(endpoint, btn) {
  const nextSpec = { ...(PROJ.spec || {}), scenes: scenes.map(s => ({ ...s, text: String(s.narration || s.text || '').trim() })) };
  const original = btn.textContent;
  btn.disabled = true; statusEl.textContent = 'Saving…';
  try {
    const res = await fetch(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ spec: nextSpec }) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || ('HTTP ' + res.status));
    statusEl.textContent = endpoint.endsWith('render')
      ? 'Saved review-spec.json. Re-render started in the background (log: review-render.log).'
      : 'Saved review-spec.json — re-run with: node engine/cli.js run review-spec.json';
  } catch (e) {
    statusEl.textContent = 'Save failed: ' + e.message;
  } finally {
    btn.disabled = false; btn.textContent = original;
  }
}
document.getElementById('save').onclick = (e) => postSpec('/api/spec', e.currentTarget);
document.getElementById('render').onclick = (e) => postSpec('/api/render', e.currentTarget);
</script></body></html>`
}

function sendJson(res, status, obj) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' })
  res.end(JSON.stringify(obj))
}

function readJsonBody(req, maxBytes = MAX_BODY_BYTES) {
  return new Promise((resolveBody, rejectBody) => {
    let size = 0
    const chunks = []
    req.on('data', (chunk) => {
      size += chunk.length
      if (size > maxBytes) {
        rejectBody(new Error('Request body too large'))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8')
        resolveBody(raw ? JSON.parse(raw) : {})
      } catch (e) {
        rejectBody(new Error(`Invalid JSON: ${e.message}`))
      }
    })
    req.on('error', rejectBody)
  })
}

function isAllowedOrigin(req, allowedOrigins) {
  const origin = req.headers.origin
  if (!origin) return true // non-browser clients / same-origin fetch in older engines
  return allowedOrigins.has(origin)
}

function serveFileRange(req, res, filePath, mime, fileSize) {
  const headers = {
    'Content-Type': mime,
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  }
  const range = req.headers.range
  if (req.method === 'HEAD') {
    res.writeHead(200, { ...headers, 'Content-Length': fileSize })
    res.end()
    return
  }
  if (range) {
    const m = /^bytes=(\d*)-(\d*)$/.exec(String(range).trim())
    if (!m || (m[1] === '' && m[2] === '')) {
      res.writeHead(416, { ...headers, 'Content-Range': `bytes */${fileSize}` })
      res.end()
      return
    }
    let start = m[1] === '' ? Math.max(0, fileSize - Number(m[2])) : Number(m[1])
    let end = m[1] === '' || m[2] === '' ? fileSize - 1 : Number(m[2])
    if (!Number.isFinite(start) || !Number.isFinite(end) || start > end || start >= fileSize) {
      res.writeHead(416, { ...headers, 'Content-Range': `bytes */${fileSize}` })
      res.end()
      return
    }
    start = Math.max(0, start)
    end = Math.min(end, fileSize - 1)
    res.writeHead(206, {
      ...headers,
      'Content-Range': `bytes ${start}-${end}/${fileSize}`,
      'Content-Length': end - start + 1,
    })
    readFile(filePath).then((buf) => res.end(buf.subarray(start, end + 1))).catch(() => res.end())
    return
  }
  res.writeHead(200, { ...headers, 'Content-Length': fileSize })
  readFile(filePath).then((buf) => res.end(buf)).catch(() => res.end())
}

export async function startReviewServer(outDir, port = 0) {
  const absDir = resolve(outDir)
  const projectPath = join(absDir, 'project.json')
  const loadProject = async () => JSON.parse(await readFile(projectPath, 'utf8'))
  let project = await loadProject()
  const videoFile = existsSync(join(absDir, 'video.mp4')) ? 'video.mp4' : 'video.webm'
  let renderChild = null
  let renderStatus = ''

  const srv = createServer(async (req, res) => {
    const urlPath = (req.url || '/').split('?')[0]
    const addr = srv.address()
    const allowedOrigins = new Set([
      `http://127.0.0.1:${addr.port}`,
      `http://localhost:${addr.port}`,
      `http://[::1]:${addr.port}`,
    ])

    const clipMatch = req.method === 'POST' && /^\/api\/scene\/(\d+)\/clip$/.exec(urlPath)
    if (clipMatch) {
      if (!isAllowedOrigin(req, allowedOrigins)) { sendJson(res, 403, { error: 'Origin not allowed' }); return }
      try {
        const idx = Number(clipMatch[1])
        if (!Array.isArray(project.scenes) || idx < 0 || idx >= project.scenes.length) {
          sendJson(res, 404, { error: 'Scene index out of range' }); return
        }
        const body = await readJsonBody(req, MAX_CLIP_BYTES)
        const safeName = basename(String(body.filename || `scene-${idx + 1}.mp4`)).replace(/[^a-zA-Z0-9._-]/g, '_')
        const clipsDir = join(absDir, 'custom-clips')
        await mkdir(clipsDir, { recursive: true })
        const dest = join(clipsDir, `scene-${idx + 1}-${safeName}`)
        const rawB64 = String(body.dataBase64 || '').replace(/^data:[^;]+;base64,/, '')
        if (!rawB64) throw new Error('Missing dataBase64 clip payload')
        await writeFile(dest, Buffer.from(rawB64, 'base64'))
        project.scenes[idx].customClip = dest
        await writeFile(projectPath, JSON.stringify(project, null, 2))
        const specPath = join(absDir, 'review-spec.json')
        const nextSpec = { ...(project.spec || {}), scenes: project.scenes }
        await writeFile(specPath, JSON.stringify(nextSpec, null, 2))
        sendJson(res, 200, { ok: true, sceneIndex: idx, clipPath: dest })
      } catch (e) {
        sendJson(res, 400, { error: e.message })
      }
      return
    }

    const regenMatch = req.method === 'POST' && /^\/api\/scene\/(\d+)\/regenerate$/.exec(urlPath)
    if (regenMatch) {
      if (!isAllowedOrigin(req, allowedOrigins)) { sendJson(res, 403, { error: 'Origin not allowed' }); return }
      try {
        const idx = Number(regenMatch[1])
        if (!Array.isArray(project.scenes) || idx < 0 || idx >= project.scenes.length) {
          sendJson(res, 404, { error: 'Scene index out of range' }); return
        }
        const body = await readJsonBody(req)
        const updatedScene = body?.scene ? { ...project.scenes[idx], ...body.scene } : project.scenes[idx]
        updatedScene.text = String(updatedScene.narration || updatedScene.text || '').trim()
        updatedScene.narration = updatedScene.text
        project.scenes[idx] = updatedScene

        const voiceDir = join(absDir, 'voice')
        const tmpVoiceDir = join(absDir, 'voice', `_regen_${idx + 1}`)
        let voiceFile = ''
        const voice = resolveVoice(project?.spec?.voice || 'auto')
        const gen = await generateClips([updatedScene], voice, { mode: project?.spec?.voiceover || 'auto', outDir: tmpVoiceDir, cache: false }).catch(() => null)
        if (gen && gen.clips && gen.clips[0]) {
          const ext = extname(gen.clips[0].file) || '.wav'
          voiceFile = `scene-${idx + 1}${ext}`
          await mkdir(voiceDir, { recursive: true })
          await copyFile(join(tmpVoiceDir, gen.clips[0].file), join(voiceDir, voiceFile))
        }
        await writeFile(projectPath, JSON.stringify(project, null, 2))
        const specPath = join(absDir, 'review-spec.json')
        await writeFile(specPath, JSON.stringify({ ...(project.spec || {}), scenes: project.scenes }, null, 2))
        sendJson(res, 200, { ok: true, sceneIndex: idx, voiceFile })
      } catch (e) {
        sendJson(res, 400, { error: e.message })
      }
      return
    }

    if (req.method === 'POST' && (urlPath === '/api/spec' || urlPath === '/api/render')) {
      if (!isAllowedOrigin(req, allowedOrigins)) {
        sendJson(res, 403, { error: 'Origin not allowed' })
        return
      }
      if (renderChild) {
        sendJson(res, 409, { error: 'A render is already running' })
        return
      }
      try {
        const body = await readJsonBody(req)
        const spec = body && body.spec && typeof body.spec === 'object' ? body.spec : body
        if (!spec || typeof spec !== 'object' || Array.isArray(spec)) throw new Error('Expected a spec object')
        const specPath = join(absDir, 'review-spec.json')
        await writeFile(specPath, JSON.stringify(spec, null, 2))
        if (urlPath === '/api/render') {
          const cliPath = fileURLToPath(new URL('./cli.js', import.meta.url))
          const logChunks = []
          const child = spawn(process.execPath, [cliPath, 'run', specPath, '--out', absDir], {
            cwd: absDir,
            windowsHide: true,
            stdio: ['ignore', 'pipe', 'pipe'],
          })
          renderChild = child
          const onData = (d) => { logChunks.push(d.toString()); if (logChunks.length > 200) logChunks.shift() }
          child.stdout.on('data', onData)
          child.stderr.on('data', onData)
          child.on('error', async (e) => {
            renderChild = null
            renderStatus = `Re-render failed to start: ${e.message}`
            await writeFile(join(absDir, 'review-render.log'), `${renderStatus}\n${logChunks.join('')}`).catch(() => {})
          })
          child.on('close', async (code) => {
            renderChild = null
            renderStatus = code === 0 ? 'Re-render complete. Reload to see the new video.' : `Re-render failed (exit ${code}). See review-render.log.`
            await writeFile(join(absDir, 'review-render.log'), `${renderStatus}\n${logChunks.join('')}`).catch(() => {})
            try { project = await loadProject() } catch { /* keep previous */ }
          })
          sendJson(res, 202, { ok: true, started: true })
        } else {
          sendJson(res, 200, { ok: true })
        }
      } catch (e) {
        sendJson(res, 400, { error: e.message })
      }
      return
    }

    if (req.method === 'GET' && urlPath === '/api/status') {
      sendJson(res, 200, { rendering: Boolean(renderChild), status: renderStatus })
      return
    }

    if ((req.method === 'GET' || req.method === 'HEAD') && (urlPath === '/' || urlPath === '/index.html')) {
      res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
        'Referrer-Policy': 'no-referrer',
      })
      res.end(buildReviewHtml(project, videoFile, renderStatus))
      return
    }

    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405)
      res.end('Method not allowed')
      return
    }

    let rel = decodeURIComponent(urlPath.replace(/^\/+/, ''))
    if (!rel || rel.includes('\0')) { res.writeHead(404); res.end('Not found'); return }
    const filePath = resolve(absDir, rel)
    if (filePath !== absDir && !filePath.startsWith(absDir + sep)) {
      res.writeHead(403)
      res.end('Forbidden')
      return
    }
    try {
      const st = await stat(filePath)
      if (!st.isFile()) { res.writeHead(404); res.end('Not found'); return }
      serveFileRange(req, res, filePath, MIME[extname(filePath).toLowerCase()] || 'application/octet-stream', st.size)
    } catch {
      res.writeHead(404)
      res.end('Not found')
    }
  })

  await new Promise((res) => srv.listen(port, '127.0.0.1', res))
  const addr = srv.address()
  return {
    url: `http://127.0.0.1:${addr.port}`,
    close: () => {
      if (renderChild) { try { renderChild.kill() } catch { /* noop */ } }
      srv.close()
    },
  }
}
