// Package D browser checks: local ranking, privacy copy, storage failure, sharing and remote
// fallback, against a production build served by tests/mock-api.mjs (never the live board).
//   node tests/mock-api.mjs /tmp/salipeli-d 4177 &   BASE_URL=http://127.0.0.1:4177 node tests/ranking.mjs local
//   node tests/mock-api.mjs /tmp/salipeli-d-remote 4177 &   BASE_URL=http://127.0.0.1:4177 node tests/ranking.mjs remote
import { chromium } from 'playwright-core'
import { readFile } from 'node:fs/promises'

const fi = JSON.parse(await readFile(new URL('../game/fi.json', import.meta.url)))
const base = process.env.BASE_URL || 'http://127.0.0.1:4177'
const mode = process.argv[2] || 'local'
const browser = await chromium.launch({...(process.env.BROWSER_PATH?{executablePath:process.env.BROWSER_PATH}:{channel:process.env.BROWSER_CHANNEL||'chrome'}) })
const errors = []
let checks = 0
function ok(cond, msg) { if (!cond) throw new Error('FAIL: ' + msg); checks++; console.log('ok  ' + msg) }

async function open(init, viewport = { width: 960, height: 540 }) {
  const context = await browser.newContext({ viewport, hasTouch: true, acceptDownloads: true })
  if (init) await context.addInitScript(init)
  const page = await context.newPage()
  page.setDefaultTimeout(12000)
  page.on('pageerror', e => { console.error(e); errors.push(e) })
  await page.goto(base)
  await page.locator('.fighter canvas').first().waitFor()
  return page
}
const shot = (page, name) => page.evaluate(() => document.fonts.ready).then(() => page.screenshot({ path: `captures/${name}.png` }))
const tap = (page, cmd) => page.locator(`[data-do="${cmd}"]`).tap()
async function start(page, nick, who = 'tuula') {
  await page.locator('.fighter.' + who).tap()
  await page.locator('#login input').fill(nick)
  await page.locator('button[type=submit]').tap()
  await page.locator('[data-value=shoulderpress]:not(.off)').waitFor()
  await page.waitForTimeout(400)
}
async function lift(page) {
  await page.locator('[data-value=shoulderpress] span').tap()
  await page.locator('[data-do=lift]').waitFor()
  await tap(page, 'lift')
  await page.waitForSelector('#roar:enabled')
}
async function finish(page, twice = false) {
  await tap(page, 'pause')
  await page.locator('[data-do=finish]').waitFor()
  // A double activation must not finish or submit twice.
  if (twice) await page.evaluate(() => { const b = document.querySelector('[data-do=finish]'); b.click(); b.click() })
  else await tap(page, 'finish')
  // A single set ends on the early-exit roast card (L8) first: confirm it.
  const quit = page.locator('[data-do=quit]')
  if (await quit.waitFor({ state: 'visible', timeout: 600 }).then(() => true, () => false)) await quit.tap()
  await page.locator('.recap').waitFor()
  await page.waitForFunction(t => document.querySelector('.ranking')?.textContent !== t, fi.loading, { timeout: 15000 })
  return page.locator('.ranking').innerText()
}
async function boardText(page) {
  await tap(page, 'board')
  await page.waitForFunction(t => !document.querySelector('#scores')?.textContent?.startsWith(t), fi.loading, { timeout: 15000 })
  return page.locator('#scores').innerText()
}

try {
  if (mode === 'local') {
    // Privacy reminder must be readable without scrolling on desktop and phone landscape.
    for (const [w, h] of [[960, 540], [812, 375]]) {
      const page = await open(null, { width: w, height: h })
      const note = page.locator('#login small')
      ok(await note.isVisible(), `privacy reminder visible at ${w}x${h}`)
      ok((await note.innerText()).includes('Älä käytä oikeaa nimeäsi'), 'privacy reminder copy')
      const box = await note.boundingBox()
      ok(box && box.y >= 0 && box.y + box.height <= h && box.x >= 0 && box.x + box.width <= w, `privacy reminder inside ${w}x${h} viewport`)
      await shot(page, `d-privacy-${w}`)
      await page.context().close()
    }

    const page = await open(`(() => {
      window.__shared = []
      navigator.canShare = () => window.__share !== 'unsupported'
      navigator.share = async data => {
        if (window.__share === 'abort') throw new DOMException('cancelled', 'AbortError')
        if (window.__share === 'denied') throw new DOMException('no gesture', 'NotAllowedError')
        window.__shared.push(data.files.map(f => f.name + ':' + f.type))
      }
    })()`)
    // Nickname validation and profanity filter block the start.
    for (const bad of ['ab', 'Saatana', 'v1ttu', 'a<b>', ' fuuuck ']) {
      await page.locator('#login input').fill(bad)
      await page.locator('button[type=submit]').tap()
      await page.waitForTimeout(150)
      ok(await page.locator('.roster').isVisible() && (await page.locator('#notice').innerText()) === fi.invalid, `nickname ${JSON.stringify(bad)} rejected`)
    }
    ok(await page.locator('#login input').getAttribute('maxlength') === '12', 'nickname input limited to 12')

    // A finish with no sets ranks nothing.
    await start(page, 'Tyhjä')
    ok((await finish(page)) === fi.noSets, 'no-set finish shows noSets and no rank')
    ok(await page.evaluate(() => localStorage.getItem('salipeli.bests.3')) === null, 'no-set finish stores nothing')

    // A short local workout is ranked on the device, without any global claim or "short" note.
    await tap(page, 'again')
    await start(page, 'Spurtti')
    await lift(page)
    const local = await finish(page, true)
    ok(local.includes(fi.local) && local.includes(`${fi.rank} 1.`) && !local.includes(fi.global), `local rank shown: ${JSON.stringify(local)}`)
    await shot(page, 'd-local-result')

    // Share: success, cancel and unsupported (download). Nothing leaves the browser.
    await page.waitForTimeout(500)
    await page.evaluate(() => { window.__share = 'ok' })
    await tap(page, 'share')
    await page.waitForFunction(() => window.__shared.length === 1)
    ok((await page.evaluate(() => window.__shared[0][0])) === 'salipeli.png:image/png', 'native share receives the PNG card')
    let downloads = 0
    page.on('download', () => downloads++)
    await page.evaluate(() => { window.__share = 'abort' })
    await tap(page, 'share')
    await page.waitForTimeout(600)
    ok(downloads === 0 && (await page.evaluate(() => window.__shared.length)) === 1, 'cancelled share does nothing else')
    for (const kind of ['unsupported', 'denied']) {
      await page.evaluate(k => { window.__share = k }, kind)
      const dl = page.waitForEvent('download')
      await tap(page, 'share')
      ok((await dl).suggestedFilename() === 'salipeli.png', `${kind} share falls back to a local download`)
    }

    // Seeded board: hostile nickname escaped, ties share a place, own row highlighted.
    await page.evaluate(() => localStorage.setItem('salipeli.bests.3', JSON.stringify([
      { nick: '<img src=x onerror="window.__xss=1">', charId: 'make', score: 900, ts: 1 },
      { nick: 'Tasan A', charId: 'jonna', score: 500, ts: 2 },
      { nick: 'Tasan B', charId: 'kalle', score: 500, ts: 3 },
      { nick: 'SPURTTI', charId: 'tuula', score: 100, ts: 4 }])))
    const seeded = await boardText(page)
    ok(await page.locator('#scores img').count() === 0 && await page.evaluate(() => window.__xss) === undefined, 'hostile local nickname is escaped')
    ok(seeded.includes('<img src=x'), 'hostile nickname shown as text')
    const places = await page.locator('#scores .row b').allInnerTexts()
    ok(places.join(' ') === '1. 2. 2. 4.', `tied scores share a place: ${places.join(' ')}`)
    ok((await page.locator('#scores .row.me').innerText()).includes('SPURTTI'), 'own row highlighted case-insensitively')
    await shot(page, 'd-board-escaped-ties')
    await tap(page, 'close')

    // Corrupted JSON does not break the board.
    await page.evaluate(() => localStorage.setItem('salipeli.bests.3', '{oops'))
    await page.reload(); await page.locator('.fighter canvas').first().waitFor()
    ok((await boardText(page)).includes(fi.empty), 'corrupted board shows the empty state')
    await page.context().close()

    // Storage throws (blocked cookies / strict privacy): memory fallback is labelled.
    const blocked = await open(`(() => {
      const deny = () => { throw new DOMException('denied', 'SecurityError') }
      Storage.prototype.getItem = deny; Storage.prototype.setItem = deny; Storage.prototype.removeItem = deny
    })()`)
    ok((await boardText(blocked)).includes(fi.sessionOnly), 'memory-only board labelled sessionOnly')
    await tap(blocked, 'close')
    await start(blocked, 'Muisti')
    await lift(blocked)
    const mem = await finish(blocked)
    ok(mem.includes(fi.local) && mem.includes(fi.sessionOnly) && mem.includes(`${fi.rank} 1.`), 'memory-only result ranked and labelled')
    await shot(blocked, 'd-memory-only-result')
    await tap(blocked, 'again')
    ok(await blocked.locator('#login input').inputValue() === 'Muisti', 'nickname remembered in memory for replay')
    await blocked.context().close()
  } else {
    const stats = () => fetch(base + '/__stats').then(r => r.json())
    // Five parallel workouts against the mock: accept, reject, 5xx, timeout, offline.
    const cases = [
      ['Ok Spurtti', r => r.includes(fi.global) && /Sija \d+\./.test(r) && !r.includes(fi.local)],
      ['Hylkäys', r => r.includes(fi.local) && r.includes(fi.error) && !r.includes(fi.global)],
      ['Kaatuja', r => r.includes(fi.local) && r.includes(fi.network) && !r.includes(fi.global)],
      ['Hidas', r => r.includes(fi.local) && r.includes(fi.network) && !r.includes(fi.global)],
      ['Ok Offline', r => r.includes(fi.local) && r.includes(fi.network) && !r.includes(fi.global)]
    ]
    const pages = {}
    await Promise.all(cases.map(async ([nick, expect]) => {
      const page = await open(null)
      pages[nick] = page
      const began = Date.now()
      await start(page, nick)
      await lift(page)
      await page.waitForTimeout(Math.max(0, 62000 - (Date.now() - began)))
      if (nick === 'Ok Offline') await page.context().setOffline(true)
      const text = await finish(page, true)
      ok(expect(text), `${nick}: ${JSON.stringify(text)}`)
      await shot(page, `d-remote-${nick.toLowerCase().replace(/\W+/g, '-')}`)
    }))
    // Short session: device only, no request.
    const short = pages['Ok Spurtti']
    await tap(short, 'again')
    await start(short, 'Ok Pika')
    await lift(short)
    const s = await finish(short)
    ok(s.includes(fi.local) && s.includes(fi.short), 'under-60 s workout stays on the device')
    // No-set replay: no request either.
    await tap(short, 'again')
    await start(short, 'Ok Spurtti')
    ok((await finish(short)) === fi.noSets, 'no-set replay')
    const { posts, issued } = await stats()
    const tokens = posts.map(p => p.token)
    ok(new Set(tokens).size === tokens.length, `one submission per session token (${tokens.length} posts, ${issued} sessions)`)
    ok(!posts.some(p => p.nick === 'Ok Pika') && posts.filter(p => p.nick === 'Ok Spurtti').length === 1, 'no post for short or no-set workouts')
    ok(!posts.some(p => p.nick === 'Ok Offline'), 'offline finish did not reach the server')

    // Global board escapes public nicknames; failure falls back with an honest label.
    const global = await boardText(short)
    ok(global.startsWith(fi.global) && await short.locator('#scores img').count() === 0 && await short.evaluate(() => window.__xss) === undefined, 'global board shown with escaped nicknames')
    await shot(short, 'd-remote-board')
    await tap(short, 'close')
    for (const m of ['down', 'slow']) {
      await fetch(`${base}/__board?mode=${m}`)
      const fallback = await boardText(short)
      ok(fallback.startsWith(fi.local) && fallback.includes(fi.network) && !fallback.includes(fi.global), `board ${m}: device board with network note`)
      if (m === 'down') await shot(short, 'd-remote-board-fallback')
      await tap(short, 'close')
    }
    await fetch(`${base}/__board?mode=ok`)
  }
  if (errors.length) throw errors[0]
  console.log(`${mode}: ${checks} checks passed`)
} finally { await browser.close() }
