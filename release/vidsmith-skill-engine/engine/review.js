// Vidsmith interactive review server — click-to-edit timeline & scene spec exporter.
import { createServer } from 'node:http'
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { readFile, stat, writeFile } from 'node:fs/promises'
import { extname, join, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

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
  @media(max-width:900px){body{grid-template-columns:1fr}.stage{border-right:0;border-bottom:1px solid #27272a}.panel{max-height:none}}
</style></head><body>
<section class="stage">
  <h2>${title}</h2>
  <video id="vid" controls playsinline poster="preview.png" src="${safeVideo}"></video>
  <p class="hint">Click a scene card to seek. Edits are saved to <code>review-spec.json</code>. Re-rendering runs the CLI in the background with the edited spec.</p>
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
const vid = document.getElementById('vid');
const list = document.getElementById('list');
const statusEl = document.getElementById('status');
const starts = (PROJ.timings || []).map(t => Number(t.start) || 0);
const scenes = (PROJ.scenes || []).map(s => ({ ...s }));
let activeCard = null;
scenes.forEach((s, i) => {
  const card = document.createElement('div'); card.className = 'card'; card.tabIndex = 0;
  const row = document.createElement('div'); row.className = 'row';
  const label = document.createElement('span'); label.textContent = 'Scene ' + (i+1) + ' · ' + (s.role || 'Point');
  const time = document.createElement('span'); time.textContent = (starts[i] || 0).toFixed(1) + 's';
  row.appendChild(label); row.appendChild(time);
  const ta = document.createElement('textarea'); ta.rows = 2; ta.value = s.text || '';
  ta.setAttribute('aria-label', 'Scene ' + (i+1) + ' text');
  ta.oninput = () => { scenes[i].text = ta.value; };
  const sel = document.createElement('select');
  sel.setAttribute('aria-label', 'Scene ' + (i+1) + ' transition');
  ['none','halftone','zoom-morph','pan-slide'].forEach(tr => {
    const o = document.createElement('option'); o.value = tr; o.textContent = 'Transition: ' + tr;
    if ((s.transition || 'none') === tr) o.selected = true;
    sel.appendChild(o);
  });
  sel.onchange = () => { scenes[i].transition = sel.value === 'none' ? undefined : sel.value; };
  const seek = () => { vid.currentTime = starts[i] || 0; if (activeCard) activeCard.classList.remove('active'); card.classList.add('active'); activeCard = card; };
  card.onclick = (e) => { if (e.target === card) seek(); };
  card.onkeydown = (e) => { if ((e.key === 'Enter' || e.key === ' ') && e.target === card) { e.preventDefault(); seek(); } };
  card.appendChild(row); card.appendChild(ta); card.appendChild(sel); list.appendChild(card);
});
async function postSpec(endpoint, btn) {
  const nextSpec = { ...(PROJ.spec || {}), scenes: scenes.map(s => ({ ...s, text: String(s.text || '').trim() })) };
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

function readJsonBody(req) {
  return new Promise((resolveBody, rejectBody) => {
    let size = 0
    const chunks = []
    req.on('data', (chunk) => {
      size += chunk.length
      if (size > MAX_BODY_BYTES) {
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
