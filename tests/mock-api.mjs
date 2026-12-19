// Local-only stand-in for the leaderboard API. Serves a built game directory and a same-origin
// /api mock so remote mode can be tested without AWS or the live board.
//   node tests/mock-api.mjs <distDir> [port=4177]
// The response mode follows the nickname prefix: "Ok…" accepts, "Hylk…" → 401, "Kaatu…" → 503,
// "Hidas…" waits 6 s (longer than the client's 4 s timeout). GET /__stats reports submissions.
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname, join, normalize, resolve } from 'node:path'

const root = resolve(process.argv[2] || 'dist')
const port = Number(process.argv[3] || process.env.PORT || 4177)
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2', '.woff': 'font/woff', '.svg': 'image/svg+xml' }
const best = new Map(), posts = [], sessions = new Set()
let issued = 0, boardMode = 'ok'
// A hostile but syntactically valid public entry, to check escaping on the global board.
best.set('xss', { nick: '<img src=x onerror="window.__xss=1">', charId: 'make', score: 900, ts: 1 })

const send = (res, status, body, delay = 0) => setTimeout(() => {
  if (res.destroyed) return
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
  res.end(JSON.stringify(body))
}, delay)
const read = req => new Promise(ok => { let s = ''; req.on('data', c => s += c); req.on('end', () => ok(s)) })
const sorted = () => [...best.values()].sort((a, b) => b.score - a.score)

createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost')
  const path = url.pathname
  if (path === '/__stats') return send(res, 200, { posts, issued })
  if (path === '/__board') { boardMode = url.searchParams.get('mode') || 'ok'; return send(res, 200, { boardMode }) }
  if (path === '/api/session' && req.method === 'POST') {
    const token = `mock-${++issued}`; sessions.add(token); return send(res, 200, { token, startedAt: Math.floor(Date.now()/1000) })
  }
  if (path === '/api/scores' && req.method === 'POST') {
    let s
    try { s = JSON.parse(await read(req)) } catch { return send(res, 400, { error: 'invalid_body' }) }
    posts.push({ token: s.token, nick: s.nick, score: s.score, sets: s.sets?.length })
    const nick = String(s.nick)
    if (nick.startsWith('Hylk')) return send(res, 401, { error: 'already_used' })
    if (nick.startsWith('Kaatu')) return send(res, 503, { error: 'unavailable' })
    if (nick.startsWith('Hidas')) return send(res, 200, { stored: true, best: s.score, rank: 1 }, 6000)
    if (!sessions.delete(s.token)) return send(res, 401, { error: 'already_used' })
    const key = nick.toLowerCase(), old = best.get(key)
    const stored = !old || s.score > old.score
    if (stored) best.set(key, { nick, charId: s.charId, score: s.score, ts: Math.floor(Date.now()/1000) })
    const mine = best.get(key)
    return send(res, 200, { stored, best: mine.score, rank: 1 + sorted().filter(e => e.score > mine.score).length })
  }
  if (path === '/api/scores' && req.method === 'GET') {
    if (boardMode === 'down') return send(res, 503, { error: 'unavailable' })
    if (boardMode === 'slow') return send(res, 200, { scores: [] }, 6000)
    const rows = sorted().slice(0, Math.min(50, Number(url.searchParams.get('limit') || 50)))
    return send(res, 200, { scores: rows.map(row => ({...row, rank: 1 + rows.filter(e => e.score > row.score).length})) })
  }
  if (path === '/api/scores/me') {
    const mine = best.get(String(url.searchParams.get('nick')).toLowerCase()) ?? null
    if (!mine) return send(res, 404, {error:'not_found'})
    return send(res, 200, { nick: mine.nick, best: mine.score, rank: 1 + sorted().filter(e => e.score > mine.score).length })
  }
  if (path.startsWith('/api/')) return send(res, 404, { error: 'not_found' })
  const file = normalize(join(root, path === '/' ? 'index.html' : decodeURIComponent(path)))
  if (!file.startsWith(root)) { res.writeHead(403); return res.end() }
  try {
    const data = await readFile(file)
    res.writeHead(200, { 'content-type': types[extname(file)] || 'application/octet-stream' })
    res.end(data)
  } catch { res.writeHead(404); res.end() }
}).listen(port, '127.0.0.1', () => console.log(`mock api + ${root} on http://127.0.0.1:${port}`))
