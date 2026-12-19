import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import fi from '../game/fi.json'
import type { Entry, Submission } from '../shared/types'

// Vitest runs in node: stub localStorage, fetch and the remote flag per test, then import
// a fresh copy of the board module so its memory fallback state starts empty.
type Mode = 'ok' | 'throws' | 'quota'
function stubStorage(mode: Mode, seed: Record<string, string> = {}) {
  const data = new Map(Object.entries(seed))
  const store = {
    getItem: (k: string) => { if (mode === 'throws') throw new DOMException('denied', 'SecurityError'); return data.get(k) ?? null },
    setItem: (k: string, v: string) => { if (mode !== 'ok') throw new DOMException('full', 'QuotaExceededError'); data.set(k, String(v)) },
    removeItem: (k: string) => { if (mode === 'throws') throw new DOMException('denied', 'SecurityError'); data.delete(k) }
  }
  vi.stubGlobal('localStorage', store)
  return data
}
async function load(remote = false) {
  vi.resetModules()
  vi.stubEnv('VITE_USE_REMOTE_LEADERBOARD', remote ? 'true' : 'false')
  return import('../game/board')
}
const sub = (nick: string, score: number, token = '', charId: Submission['charId'] = 'tuula'): Submission =>
  ({ nick, score, charId, token, version: 2, sets: [{ kind: 'lift', at: 0, exercise: 'squat', kg: 40, reps: 5, success: true, viewers: 0 }] })
const key = 'salipeli.bests.3'
const reply = (status: number, body: unknown) => Promise.resolve(new Response(JSON.stringify(body), { status }))

beforeEach(() => { vi.useRealTimers() })
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.restoreAllMocks() })

describe('device board', () => {
  it('keeps the best score per nickname case-insensitively and persists it', async () => {
    const data = stubStorage('ok')
    const b = await load()
    expect((await b.record(sub('Spurtti', 300), 90000)).rank).toBe(1)
    const lower = await b.record(sub('SPURTTI', 200), 90000)
    expect(lower.best.score).toBe(300)
    expect(lower.best.nick).toBe('Spurtti')
    const higher = await b.record(sub('spurtti', 500), 90000)
    expect(higher.best).toMatchObject({ nick: 'spurtti', score: 500 })
    const { scores, label, note } = await b.leaderboard()
    expect(scores).toHaveLength(1)
    expect(label).toBe(fi.local)
    expect(note).toBe('')
    expect(JSON.parse(data.get(key)!)).toHaveLength(1)
  })

  it('uses competition ranking for ties on both the result and the board', async () => {
    stubStorage('ok')
    const b = await load()
    await b.record(sub('Alfa', 500), 90000)
    await b.record(sub('Beta', 300), 90000)
    const tie = await b.record(sub('Gamma', 300), 90000)
    await b.record(sub('Delta', 100), 90000)
    expect(tie.rank).toBe(2)
    const { scores } = await b.leaderboard()
    expect(scores.map(s => s.nick)).toEqual(['Alfa', 'Beta', 'Gamma', 'Delta'])
    // Regression: the board used to number rows 1,2,3,4 although the result said "Sija 2" for both 300s.
    expect(b.places(scores)).toEqual([1, 2, 2, 4])
    const gamma = scores.findIndex(s => s.nick === 'Gamma')
    expect(b.places(scores)[gamma]).toBe(tie.rank)
  })

  it('recovers from corrupted, non-array and tampered JSON', async () => {
    for (const bad of ['{not json', '{"a":1}', 'null', '42']) {
      stubStorage('ok', { [key]: bad })
      const b = await load()
      expect((await b.leaderboard()).scores).toEqual([])
      expect((await b.record(sub('Toipuja', 50), 90000)).rank).toBe(1)
    }
    const tampered: unknown[] = [null, 7, { nick: 'X', charId: 'hacker', score: 9 }, { nick: 'Y', charId: 'make', score: 'NaN' },
      { nick: 'dup', charId: 'make', score: 10, ts: 1 }, { nick: 'DUP', charId: 'kalle', score: 40, ts: 2 }, { nick: 'low', charId: 'jonna', score: 5, ts: 3 }]
    stubStorage('ok', { [key]: JSON.stringify(tampered) })
    const b = await load()
    // Duplicates collapse to the best, invalid rows vanish, and the board is re-sorted.
    expect((await b.leaderboard()).scores.map(s => [s.nick, s.score])).toEqual([['DUP', 40], ['low', 5]])
  })

  it('falls back to memory and says so when storage throws', async () => {
    stubStorage('throws')
    const b = await load()
    // Regression: before any write the board claimed nothing about losing results.
    expect((await b.leaderboard()).note).toBe(fi.sessionOnly)
    const r = await b.record(sub('Muisti', 120), 90000)
    expect(r).toMatchObject({ label: fi.local, note: fi.sessionOnly, rank: 1 })
    expect((await b.leaderboard()).scores[0].nick).toBe('Muisti')
    b.storage.put('salipeli.nick', 'Muisti')
    expect(b.storage.read('salipeli.nick')).toBe('Muisti')
  })

  it('reads back refused writes from memory when getItem still works (quota / private mode)', async () => {
    stubStorage('quota', { 'salipeli.nick': 'Vanha' })
    const b = await load()
    b.storage.put('salipeli.nick', 'Uusi')
    // Regression: read() preferred the stale stored value over the value just written.
    expect(b.storage.read('salipeli.nick')).toBe('Uusi')
    expect((await b.record(sub('Uusi', 10), 90000)).note).toBe(fi.sessionOnly)
  })

  it('does not overwrite scores saved by another tab', async () => {
    const data = stubStorage('ok')
    const b = await load()
    await b.record(sub('Tab A', 100), 90000)
    const other = JSON.parse(data.get(key)!) as Entry[]
    data.set(key, JSON.stringify([...other, { nick: 'Tab B', charId: 'make', score: 200, ts: 5 }]))
    await b.record(sub('Tab A', 50), 90000)
    expect((await b.leaderboard()).scores.map(s => s.nick)).toEqual(['Tab B', 'Tab A'])
  })
})

describe('remote board (mocked same-origin /api)', () => {
  const ok = { stored: false, best: 350, rank: 7 }

  it('reports a global rank only when the server accepted the score', async () => {
    const data = stubStorage('ok')
    const fetch = vi.fn((url: string) => url === '/api/session' ? reply(200, { token: 't1' }) : reply(200, ok))
    vi.stubGlobal('fetch', fetch)
    const b = await load(true)
    expect(await b.begin()).toBe('t1')
    const r = await b.record(sub('Spurtti', 300, 't1'), 61000)
    expect(r).toMatchObject({ label: fi.global, rank: 7, best:{score:350}, note: '' })
    expect(fetch).toHaveBeenCalledWith('/api/scores',expect.objectContaining({
      method:'POST', body:expect.stringContaining('"version":"1.0.0"')
    }))
    // The local copy is always kept as well.
    expect(JSON.parse(data.get(key)!)[0].nick).toBe('Spurtti')
  })

  it.each([
    ['rejection (4xx)', () => reply(409, { error: 'already_used' }), fi.error],
    ['server error (5xx)', () => reply(503, { error: 'unavailable' }), fi.network],
    ['network failure', () => Promise.reject(new TypeError('Failed to fetch')), fi.network],
    ['malformed body', () => Promise.resolve(new Response('<html>', { status: 200 })), fi.network],
    ['HTML in rank', () => reply(200, { ...ok, rank: '<img src=x onerror=alert(1)>' }), fi.network],
    ['invalid best', () => reply(200, { best: { nick: 'x', charId: 'nobody', score: 1 }, rank: 1 }), fi.network]
  ])('falls back to the device board on %s without claiming a global result', async (_, response, note) => {
    stubStorage('ok')
    vi.stubGlobal('fetch', vi.fn(response))
    const b = await load(true)
    const r = await b.record(sub('Spurtti', 300, 'tok'), 61000)
    expect(r.label).toBe(fi.local)
    expect(r.note).toBe(note)
    expect(r.rank).toBe(1)
    expect(typeof r.rank).toBe('number')
  })

  it('times out after 4 s and falls back', async () => {
    stubStorage('ok')
    vi.useFakeTimers()
    vi.stubGlobal('fetch', vi.fn((_: string, init: RequestInit) => new Promise((_, reject) =>
      init.signal!.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError'))))))
    const b = await load(true)
    const pending = b.record(sub('Hidas', 80, 'tok'), 61000)
    await vi.advanceTimersByTimeAsync(4001)
    expect(await pending).toMatchObject({ label: fi.local, note: fi.network })
    const token = b.begin()
    await vi.advanceTimersByTimeAsync(4001)
    expect(await token).toBe('')
  })

  it('skips the server without a token or under 60 s, but still ranks locally', async () => {
    stubStorage('ok')
    const fetch = vi.fn(() => reply(200, ok))
    vi.stubGlobal('fetch', fetch)
    const b = await load(true)
    expect(await b.record(sub('Lyhyt', 50, 'tok'), 59999)).toMatchObject({ label: fi.local, note: fi.short })
    expect(await b.record(sub('Lyhyt', 50, ''), 90000)).toMatchObject({ label: fi.local, note: fi.network })
    expect(fetch).not.toHaveBeenCalled()
  })

  it('submits once per session token on repeated finishes', async () => {
    stubStorage('ok')
    const fetch = vi.fn(() => reply(200, ok))
    vi.stubGlobal('fetch', fetch)
    const b = await load(true)
    const [a, c] = await Promise.all([b.record(sub('Spurtti', 300, 'once'), 61000), b.record(sub('Spurtti', 300, 'once'), 61000)])
    await b.record(sub('Spurtti', 300, 'once'), 61000)
    expect(fetch).toHaveBeenCalledTimes(1)
    expect(a).toBe(c)
    await b.record(sub('Spurtti', 300, 'next'), 61000)
    expect(fetch).toHaveBeenCalledTimes(2)
  })

  it('keeps both notes when the server fails and storage is memory-only', async () => {
    stubStorage('throws')
    vi.stubGlobal('fetch', vi.fn(() => reply(503, {})))
    const b = await load(true)
    const r = await b.record(sub('Spurtti', 300, 'tok'), 61000)
    expect(r.note).toContain(fi.network)
    expect(r.note).toContain(fi.sessionOnly)
    const board = await b.leaderboard()
    expect(board.label).toBe(fi.local)
    expect(board.note).toContain(fi.network)
    expect(board.note).toContain(fi.sessionOnly)
  })

  it('shows the global top list, filtered and sorted, when it loads', async () => {
    stubStorage('ok')
    vi.stubGlobal('fetch', vi.fn(() => reply(200, { scores: [
      { nick: 'B', charId: 'make', score: 10, ts: 1 }, { nick: 'bad', charId: 'x', score: 99, ts: 1 }, { nick: 'A', charId: 'kalle', score: 20, ts: 1 }] })))
    const b = await load(true)
    const board = await b.leaderboard()
    expect(board.label).toBe(fi.global)
    expect(board.scores.map(s => s.nick)).toEqual(['A', 'B'])
  })
})
