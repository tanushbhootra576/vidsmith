// Vidsmith interactive review server — click-to-edit timeline & scene spec exporter.
import { createServer } from 'node:http'
import { existsSync } from 'node:fs'
import { readFile, writeFile } from 'node:fs/promises'
import { extname, join, resolve } from 'node:path'

const MIME = {
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.png': 'image/png',
  '.srt': 'text/plain; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
}

export function buildReviewHtml(project, videoFile = 'video.mp4') {
  const payload = JSON.stringify(project || {}).replace(/</g, '\\u003c')
  const title = String(project?.spec?.idea || 'Vidsmith Review').replace(/</g, '')
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title} — Review</title>
<style>
  body{margin:0;background:#111116;color:#f4f4f5;font-family:system-ui,sans-serif;display:grid;grid-template-columns:1.2fr 1fr;min-height:100vh}
  .stage{padding:24px;display:flex;flex-direction:column;gap:12px;border-right:1px solid #27272a}
  video{width:100%;max-height:76vh;border-radius:10px;background:#000}
  .panel{padding:24px;overflow-y:auto;display:flex;flex-direction:column;gap:12px}
  .card{background:#18181f;border:1px solid #27272a;border-radius:8px;padding:12px;display:flex;flex-direction:column;gap:8px;cursor:pointer}
  .card.active{border-color:#2563eb}
  .row{display:flex;justify-content:space-between;align-items:center;font-size:12px;color:#a1a1aa}
  textarea,select{background:#111116;color:#f4f4f5;border:1px solid #3f3f46;border-radius:6px;padding:8px;font:inherit;width:100%;box-sizing:border-box}
  button{background:#2563eb;color:#fff;border:0;border-radius:6px;padding:10px 16px;font-weight:700;cursor:pointer}
  #status{font-size:13px;color:#10b981}
  @media(max-width:900px){body{grid-template-columns:1fr}}
</style></head><body>
<section class="stage">
  <h2 style="margin:0">${title}</h2>
  <video id="vid" controls playsinline poster="preview.png" src="${videoFile}"></video>
</section>
<aside class="panel">
  <div class="row"><strong>Timeline Scenes</strong><button id="save">Save review-spec.json</button></div>
  <div id="status"></div>
  <div id="list"></div>
</aside>
<script>
const PROJ = ${payload};
const vid = document.getElementById('vid');
const list = document.getElementById('list');
const scenes = (PROJ.scenes || []).map(s => ({ ...s }));
let acc = 0;
const starts = scenes.map(s => { const t = acc; acc += Math.max(1.5, (String(s.text||'').split(/\\s+/).length / 150) * 60); return t; });
scenes.forEach((s, i) => {
  const card = document.createElement('div'); card.className = 'card';
  card.innerHTML = '<div class="row"><span>Scene ' + (i+1) + ' · ' + (s.role||'Point') + '</span><span>' + starts[i].toFixed(1) + 's</span></div>';
  const ta = document.createElement('textarea'); ta.rows = 2; ta.value = s.text || '';
  ta.oninput = () => { scenes[i].text = ta.value; };
  const sel = document.createElement('select');
  ['none','halftone','zoom-morph','pan-slide'].forEach(tr => {
    const o = document.createElement('option'); o.value = tr; o.textContent = 'Transition: ' + tr;
    if ((s.transition || 'none') === tr) o.selected = true;
    sel.appendChild(o);
  });
  sel.onchange = () => { scenes[i].transition = sel.value === 'none' ? undefined : sel.value; };
  card.onclick = () => { vid.currentTime = starts[i]; document.querySelectorAll('.card').forEach(c => c.classList.remove('active')); card.classList.add('active'); };
  card.appendChild(ta); card.appendChild(sel); list.appendChild(card);
});
document.getElementById('save').onclick = async () => {
  const nextSpec = { ...(PROJ.spec || {}), scenes };
  const res = await fetch('/api/spec', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(nextSpec, null, 2) });
  document.getElementById('status').textContent = res.ok ? 'Saved review-spec.json — re-run with: vidsmith run review-spec.json' : 'Save failed';
};
</script></body></html>`
}

export async function startReviewServer(outDir, port = 0) {
  const absDir = resolve(outDir)
  const project = JSON.parse(await readFile(join(absDir, 'project.json'), 'utf8'))
  const videoFile = existsSync(join(absDir, 'video.mp4')) ? 'video.mp4' : 'video.webm'

  const srv = createServer(async (req, res) => {
    const urlPath = (req.url || '/').split('?')[0]
    if (req.method === 'POST' && urlPath === '/api/spec') {
      let body = ''
      req.on('data', (d) => { body += d.toString() })
      req.on('end', async () => {
        try {
          const parsed = JSON.parse(body)
          await writeFile(join(absDir, 'review-spec.json'), JSON.stringify(parsed, null, 2))
          res.writeHead(200, { 'Content-Type': 'application/json' })
          res.end('{"ok":true}')
        } catch (e) {
          res.writeHead(400)
          res.end(String(e.message))
        }
      })
      return
    }
    if (urlPath === '/' || urlPath === '/index.html') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
      res.end(buildReviewHtml(project, videoFile))
      return
    }
    const safeName = urlPath.replace(/^\/+/, '').replace(/\.\./g, '')
    const filePath = join(absDir, safeName)
    if (!existsSync(filePath)) { res.writeHead(404); res.end('Not found'); return }
    const buf = await readFile(filePath)
    res.writeHead(200, { 'Content-Type': MIME[extname(filePath)] || 'application/octet-stream' })
    res.end(buf)
  })

  await new Promise((res) => srv.listen(port, '127.0.0.1', res))
  const addr = srv.address()
  return { url: `http://127.0.0.1:${addr.port}`, close: () => srv.close() }
}
