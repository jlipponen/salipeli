// Package C pacing simulator. Seeded, local, read-only: it imports the real
// shared rules (replay/risk/maxKg/exercises/mulberry32), the real Crowd state
// machine and the real floor router, then drives a scripted "player" through
// the same frame loop order as game/gym.ts. It is NOT human evidence.
//
//   npx vite-node tools/pacing.ts                       # full matrix, 200 seeds
//   npx vite-node tools/pacing.ts -- --seeds 50 --think sweep
//   npx vite-node tools/pacing.ts -- --log tuula:balanced:7
//   npx vite-node tools/pacing.ts -- --set maxEnergy=150   # in-memory what-if only
//   npx vite-node tools/pacing.ts -- --json /tmp/pacing.json
import { writeFileSync } from 'node:fs'
import b from '../shared/balance.json'
import { exercises, maxKg, mulberry32, reach, replay, risk, scoreLimit } from '../shared/scoring'
import { characters, groups, type Action, type Character, type Exercise, type Group, type Lift, type Result } from '../shared/types'
import { Crowd, type Visitor } from '../game/crowd'
import { distance, move, spot, kindOf, project, route, inHazard, same, stations, WORLD, type Point } from '../game/floor'

// ---------------------------------------------------------------- arguments
const argv = process.argv.slice(2).filter(a => a !== '--')
const arg = (name: string) => { const i = argv.indexOf('--' + name); return i >= 0 ? argv[i + 1] : undefined }
const SEEDS = Number(arg('seeds') ?? 200)
const THINK = arg('think') ?? 'typical'
const DT = Number(arg('dt') ?? 1000 / 60)
const LOG = arg('log')
const JSON_OUT = arg('json')
const overrides: Record<string, number> = {}
argv.forEach((a, i) => {
  if (a !== '--set') return
  const [k, v] = argv[i + 1].split('=')
  if (!(k in b)) throw new Error('Unknown balance key ' + k)
  overrides[k] = Number(v)
})
// What-if only: patches the in-memory module object for this process. The file is untouched.
Object.assign(b as Record<string, number>, overrides)

// ---------------------------------------------------------------- think-time assumptions
// Milliseconds of human decision time. These are assumptions, not measurements.
// pick: after a set (result bubble) until tapping the next station label.
// panel: reading a deck for a move not tried before; revisit: settings remembered.
// tap: each extra button press (kg ±, rep ±, move choice, roar). The deck has no % presets: kg is stepped from the remembered/default weight.
type Think = { pick: number; panel: number; revisit: number; tap: number; start: number }
const profiles: Record<string, Think> = {
  fast:    { pick: 600,  panel: 1200, revisit: 600,  tap: 250, start: 2000 },
  typical: { pick: 1200, panel: 2500, revisit: 1200, tap: 350, start: 4000 },
  slow:    { pick: 2500, panel: 5000, revisit: 2500, tap: 500, start: 8000 }
}

// ---------------------------------------------------------------- panel replica (game/hud.ts)
const top = (c: Character, e: Exercise) => Math.floor(b.maxLoad * maxKg(c, e) / b.kgStep) * b.kgStep
function preset(c: Character, e: Exercise, n: number) {
  const steps = maxKg(c, e) * n / 100 / b.kgStep
  return Math.min(top(c, e), Math.max(1, n >= 90 ? Math.ceil(steps) : Math.floor(steps)) * b.kgStep)
}
// Choices a player would make: open and stiff (riskier) lifts. Locked moves can't be picked and players
// learn at once that an unbendable snatch/jerk always fails, so no strategy picks those.
const open = (c: Character) => exercises.filter(e => reach(c, e) === 'open' || reach(c, e) === 'stiff')
// Deck default (game/hud.ts): first open, then stiff, unbendable, locked move; first visit at safeLoad (75 %).
const rank = ['open', 'stiff', 'unbendable', 'locked']
const deckDefault = (c: Character, kind: string) =>
  exercises.filter(x => x.station === kind).reduce((a, x) => rank.indexOf(reach(c, x)) < rank.indexOf(reach(c, a)) ? x : a)
const startKg = (c: Character, e: Exercise) => Math.min(top(c, e), Math.max(1, Math.floor(maxKg(c, e) * b.safeLoad / b.kgStep)) * b.kgStep)

// ---------------------------------------------------------------- strategies
type Plan = { station: string; exercise?: Exercise; pct: number; reps: number; roar: boolean; sets: number }
type Ctx = {
  c: Character; now: number; pos: Point; state: Result; crowd: Crowd; rnd: () => number
  volume: Record<Group, number>; lastStation: string; lastRoar: number; boostFree?: boolean; avoid: Set<string>
}
type Strategy = {
  name: string
  attentive: number          // chance to stop before entering the zone during a telegraphed lift
  quitOnDim: number          // chance per decision to quit once the vignette dims (energy < 15 % of max)
  viewerWait: number         // ms willing to wait at a deck for an audience
  plan(x: Ctx): Plan
}
// Real A* path length (tiles) on the 240 m2 map. Cached per (tile, station); planning ignores a hazard that is
// not lit yet, like the game's tap handler does (it passes crowd.avoid(now), which is undefined while idle).
const lenCache = new Map<string, number>()
const walkLen = (from: Point, station: string) => {
  const f = { x: Math.round(from.x), y: Math.round(from.y) }, ck = `${f.x},${f.y}>${station}`
  const hit = lenCache.get(ck); if (hit !== undefined) return hit
  const p = route(f, spot(station)); let d = 0, q = f
  for (const r of p) { d += distance(q, r); q = r }
  lenCache.set(ck, d); return d
}
/** Every concrete (exercise, station) the player may choose: player stations of the exercise's kind. */
const spots = (es: Exercise[]) => es.flatMap(e => stations.filter(s => s.kind === e.station).map(s => ({ e, station: s.name })))
const uncovered = (s: Result) => groups.filter(g => s.coverage[g] < 1)
function forGroup(x: Ctx, g: Group, jitter: number) {
  const all = spots(open(x.c).filter(e => e.groups.includes(g)))
  const free = all.filter(o => !x.avoid.has(o.station) && !x.crowd.busy(o.station))
  const opts = free.length ? free : all
  // Nearest free station with a bit of personal preference noise; best points per energy at that station's kind.
  const scored = opts.map(o => ({ o, d: walkLen(x.pos, o.station) + x.rnd() * jitter + (o.station === x.lastStation ? 2 : 0) }))
  scored.sort((a, b2) => a.d - b2.d)
  const station = scored[0].o.station
  const here = opts.filter(o => o.station === station).map(o => o.e).sort((a, b2) => b2.k / b2.c - a.k / a.c)
  return { e: here[0], station }
}
function leastGroup(x: Ctx) {
  const left = uncovered(x.state)
  if (left.length) return left
  const total = groups.reduce((s, g) => s + x.volume[g], 0) || 1
  const min = Math.min(...groups.map(g => x.volume[g] / total))
  return groups.filter(g => x.volume[g] / total <= min + 0.05)
}
const pickOne = <T>(rnd: () => number, a: T[]) => a[Math.floor(rnd() * a.length)]
const strategies: Strategy[] = [
  {
    name: 'cautious', attentive: 0.9, quitOnDim: 0.6, viewerWait: 0,
    plan(x) {
      const { e, station } = forGroup(x, pickOne(x.rnd, leastGroup(x)), 6)
      return { station, exercise: e, pct: x.rnd() < 0.6 ? 50 : 75, reps: x.rnd() < 0.5 ? 5 : 6, roar: x.rnd() < 0.05, sets: 1 + (x.rnd() < 0.4 ? 1 : 0) }
    }
  },
  {
    name: 'balanced', attentive: 0.6, quitOnDim: 0.2, viewerWait: 0,
    plan(x) {
      const left = leastGroup(x)
      // Chase coverage: nearest machine for any still-needed group.
      const cands = left.map(g => forGroup(x, g, 2))
      cands.sort((a, b2) => walkLen(x.pos, a.station) - walkLen(x.pos, b2.station))
      const { e, station } = cands[0]
      return { station, exercise: e, pct: 75, reps: 8, roar: !!x.boostFree && x.rnd() < 0.15, sets: 1 + (x.rnd() < 0.3 ? 1 : 0) }
    }
  },
  {
    name: 'show-off', attentive: 0.3, quitOnDim: 0, viewerWait: 5000,
    plan(x) {
      const need = uncovered(x.state)
      const every = spots(open(x.c)), free = every.filter(o => !x.avoid.has(o.station) && !x.crowd.busy(o.station))
      const best = (free.length ? free : every).map(({ e, station }) => {
        const st = spot(station)
        const near = x.crowd.people.filter(v => v.attention <= x.now && v !== x.crowd.lifting && v.pose !== 'phone' && distance(v.pos, st) < b.viewerDistance).length
        const u = e.s * (1 + Math.min(near, b.maxViewers)) + (e.groups.some(g => need.includes(g)) ? 1.5 : 0)
          - 0.1 * walkLen(x.pos, station) - (station === x.lastStation ? 1 : 0) + x.rnd() * 1.5
        return { e, station, u }
      }).sort((a, b2) => b2.u - a.u)[0]
      const roar = x.now - x.lastRoar >= b.hoarseMs || x.rnd() < 0.3
      return { station: best.station, exercise: best.e, pct: x.rnd() < 0.5 ? 90 : 100, reps: 3 + Math.floor(x.rnd() * 3), roar, sets: 1 }
    }
  }
]

// ---------------------------------------------------------------- one run
type Run = {
  char: string; strategy: string; seed: number; think: string
  activeMs: number; sets: number; failures: number; walkMs: number; haltMs: number; busyMs: number
  frozenMs: number; liftMs: number; plateMs: number; thinkMs: number; crossings: number; plates: number
  roars: number; busyDenials: number; groups: number; firstAllMs: number | null
  score: number; points: number; show: number; fines: number; multiplier: number; unbalanced: boolean
  finish: 'exhausted' | 'quit' | 'cap'; log?: string[]
}
const fmt = (ms: number) => { const s = Math.round(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` }

export function simulate(c: Character, strat: Strategy, seed: number, think: Think, thinkName: string, keepLog = false): Run {
  const game = mulberry32(seed)                       // like gym.ts: one stream for crowd + outcomes
  const me = mulberry32((seed ^ 0x5a17e) * 2654435761) // player behaviour stream
  const lines: string[] = []
  const note = (now: number, s: string) => { if (keepLog) lines.push(`${fmt(now).padStart(5)}  ${s}`) }
  const crowd = new Crowd(game, () => {})
  const log: Action[] = []
  let state = replay(c, [], 0)
  let now = 0
  const pos: Point = { ...spot('start') }
  let path: Point[] = [], target = '', place = ''
  let active: { lift: Lift; audience: Visitor[] } | undefined
  let collapsed = 0, frozen = 0, crossed = -Infinity
  let plate: { start: number; origin: { x: number; y: number }; dir: number } | undefined
  let lastPhase = 'idle', liftEvent = 0, eventAttentive = false
  const volume: Record<Group, number> = { legs: 0, push: 0, pull: 0, core: 0 }
  let lastStation = '', lastRoar = -Infinity
  const r: Run = {
    char: c.id, strategy: strat.name, seed, think: thinkName, activeMs: 0, sets: 0, failures: 0, walkMs: 0, haltMs: 0,
    busyMs: 0, frozenMs: 0, liftMs: 0, plateMs: 0, thinkMs: 0, crossings: 0, plates: 0, roars: 0,
    busyDenials: 0, groups: 0, firstAllMs: null, score: 0, points: 0, show: 0, fines: 0, multiplier: 1,
    unbalanced: false, finish: 'cap'
  }
  // Behaviour state machine.
  type Mode = 'decide' | 'walk' | 'deck' | 'done'
  let mode = 'decide' as Mode, wakeAt = think.start * (0.6 + me() * 0.8), plan: Plan | undefined, setsLeft = 0
  let denied = new Map<string, number>(), avoid = new Map<string, number>(), seen = new Set<string>(), viewerDeadline = 0, waitingBusy = false
  const jit = (ms: number) => ms * (0.6 + me() * 0.8)
  const busy = () => !!(active || collapsed || plate)

  function apply(a: Action) {
    log.push(a); state = replay(c, log, now)
    if (!state.energy) { collapsed = now + 1900; path = []; place = ''; note(now, 'energy 0 -> collapse') }
  }
  function arrive() {
    place = target; target = ''
    if (!place) return
    mode = 'deck'
    const e = plan!.exercise!
    const def = deckDefault(c, kindOf(place))
    let taps = 1 // "Tee sarja"
    if (def.id !== e.id) taps++
    const key = e.id
    // kg steps from the 75 % default + reps from default 8 (later visits remember both).
    if (!seen.has(key)) { taps += Math.round(Math.abs(preset(c, e, plan!.pct) - startKg(c, e)) / b.kgStep) + Math.abs(plan!.reps - 8) }
    if (plan!.roar) taps++
    wakeAt = now + jit(seen.has(key) ? think.revisit : think.panel) + taps * think.tap
    seen.add(key)
    viewerDeadline = wakeAt + strat.viewerWait
  }
  function go(station: string) {
    const v = crowd.busy(station)
    if (v) return false
    target = station; path = route(pos, spot(station))
    if (!path.length) { if (!same({ x: Math.round(pos.x), y: Math.round(pos.y) }, spot(station))) throw new Error('unreachable station ' + station); arrive() } else mode = 'walk'
    return true
  }
  const CAP = 30 * 60000
  while (now < CAP) {
    const dt = Math.min(80, DT)
    now += dt
    if (collapsed && now >= collapsed) { r.finish = 'exhausted'; break }
    // Steady drain (game: Workout.drain): re-read the state every frame while no set is running.
    if (!active && !collapsed) {
      state = replay(c, log, now)
      if (!state.energy) { collapsed = now + 1900; path = []; place = ''; note(now, 'drained -> collapse') }
    }
    // tickLift
    if (active) {
      const { lift, audience } = active
      if (now - lift.at >= lift.reps * b.repMs) {
        active = undefined; apply(lift); r.sets++
        const e = exercises.find(x => x.id === lift.exercise)!
        if (lift.success) { for (const g of e.groups) volume[g] += lift.kg * lift.reps / e.groups.length }
        else r.failures++
        for (const v of audience) v.attention = now + 16000
        note(now, `${lift.success ? 'OK  ' : 'FAIL'} ${lift.exercise} ${lift.kg} kg x${lift.reps} viewers ${lift.viewers} -> score ${state.score}`)
        if (r.firstAllMs === null && groups.every(g => state.coverage[g] >= 1)) { r.firstAllMs = now; note(now, 'all four groups covered') }
        if (!lift.success && !collapsed) {
          const p = project(pos); plate = { start: now, origin: p, dir: p.x > WORLD.width / 2 ? -1 : 1 }  // game: towards screen middle; camera-free approximation
        }
        place = ''
        if (!collapsed) {
          if (setsLeft > 1 && plan) { setsLeft--; mode = 'decide'; wakeAt = now + jit(think.revisit) + think.tap; place = '' }
          else { setsLeft = 0; plan = undefined; mode = 'decide'; wakeAt = now + jit(think.pick) }
        }
      } else r.liftMs += dt
    }
    if (plate) {
      r.plateMs += dt
      const t = (now - plate.start) / 970
      const disc = { x: plate.origin.x + t * 215 * plate.dir, y: plate.origin.y + t * 44 - 12 - Math.abs(Math.cos(t * 9)) * 16 * (1 - t) }
      const victim = crowd.people.find(v => { const p = project(v.pos); return distance({ x: p.x, y: p.y - 14 }, disc) < 29 })
      if (victim || t >= 1) {
        plate = undefined
        if (victim) { apply({ kind: 'plate', at: now }); r.plates++; note(now, `plate hits ${victim.id} -25`) }
      }
    }
    if (frozen && now >= frozen) frozen = 0
    // movement, with optional attentive stop before the telegraphed zone
    if (path.length && !frozen) {
      // The danger zone is hidden: the player walks straight through.
      move(pos, path, dt * 0.0044); r.walkMs += dt; if (!path.length) arrive()
    } else if (frozen) r.frozenMs += dt
    crowd.update(now, dt, target || place)
    const phase = crowd.phase(now)
    if (phase !== lastPhase) { if (phase === 'warning') liftEvent++; lastPhase = phase }
    if (crowd.exposed(now) && inHazard(pos, crowd.lane) && !busy() && now - crossed >= b.cooldownMs) {
      crossed = now; frozen = now + b.freezeMs; apply({ kind: 'cross', at: now }); r.crossings++
      note(now, `crossed the platform zone -100 (score ${state.score})`)
    }
    // ------------------------------------------------ player decisions
    if (waitingBusy && mode === 'decide') r.busyMs += dt
    if (collapsed || (mode as Mode) === 'walk') continue
    if (busy() || now < frozen) continue
    if (mode === 'decide' && now >= wakeAt) {
      // Quit check (pause -> finish). Active clock stops at pause.
      if (state.energy < 0.15 * b.maxEnergy && log.some(a => a.kind === 'lift') && me() < strat.quitOnDim) { r.finish = 'quit'; note(now, 'quits from pause menu'); break }
      if (!plan) {
        const ctx: Ctx = { c, now, pos, state: replay(c, log, now), crowd, rnd: me, volume, lastStation, lastRoar,
          avoid: new Set([...avoid].filter(([, until]) => until > now).map(([k]) => k)) }
        ctx.boostFree = !ctx.state.boost
        plan = strat.plan(ctx); setsLeft = plan.sets; denied = new Map()
      }
      if (go(plan.station)) { if (waitingBusy) waitingBusy = false; continue }
      // Busy machine: "Hetki vielä!". Wait and retry twice, then pick again.
      r.busyDenials++
      const plan_station = plan.station
      const n = (denied.get(plan.station) ?? 0) + 1; denied.set(plan.station, n)
      note(now, `${plan.station} busy (${n})`)
      wakeAt = now + jit(1500); waitingBusy = true
      // After two refusals the player gives up on that machine for ~10 s and replans.
      if (n >= 2) { plan = undefined; avoid.set(plan_station, now + 10000) }
      continue
    }
    if ((mode as Mode) === 'deck' && now >= wakeAt) {
      const p = plan!, e = p.exercise!
      const audienceNow = crowd.viewers(pos, now)
      if (strat.viewerWait && !audienceNow.length && now < viewerDeadline) continue
      if (p.roar && !(replay(c, log, now).boost)) {
        apply({ kind: 'roar', at: now }); r.roars++; lastRoar = now; note(now, 'roar')
        p.roar = false; if (collapsed) continue
      }
      const kg = preset(c, e, p.pct)
      const cur = replay(c, log, now)
      const audience = kg >= maxKg(c, e) * b.showLoad ? audienceNow : []
      const success = game() >= risk(c, e, kg, p.reps, cur.energy, cur.boost)
      active = { lift: { kind: 'lift', at: now, exercise: e.id, kg, reps: p.reps, success, viewers: audience.length }, audience }
      lastStation = place; mode = 'decide'; wakeAt = Infinity
      if (setsLeft > 1) plan = p
    }
  }
  r.activeMs = now
  r.thinkMs = now - r.walkMs - r.haltMs - r.frozenMs - r.liftMs - r.plateMs - r.busyMs
  const final = replay(c, log, now)
  if (final.score !== state.score && !collapsed) throw new Error('replay drift')
  Object.assign(r, { score: final.score, points: final.points, show: final.show, fines: final.fines, multiplier: final.multiplier, unbalanced: final.unbalanced })
  r.groups = groups.filter(g => final.coverage[g] >= 1).length
  if (!Object.keys(overrides).length && final.score > scoreLimit) throw new Error('scoreLimit exceeded')
  if (keepLog) {
    lines.unshift(`# ${c.id} / ${strat.name} / seed ${seed} / think ${thinkName}`)
    lines.push(`end ${r.finish} at ${fmt(now)}: score ${final.score} (points ${final.points.toFixed(1)} x${final.multiplier} + show ${final.show} - fines ${final.fines}), ${r.groups}/4 groups`)
    r.log = lines
  }
  return r
}

// ---------------------------------------------------------------- reporting
const q = (xs: number[], p: number) => { const s = [...xs].sort((a, b2) => a - b2); return s[Math.min(s.length - 1, Math.max(0, Math.round(p * (s.length - 1))))] }
const pct = (n: number, d: number) => `${Math.round(100 * n / d)}%`
const tiers = [250, 750, 1750, 3000]
const titles = ['Sohvaperuna', 'Torstain treenaaja', 'Rautahirmu', 'Salin kuningas', 'Rauta-Jumala']
const tier = (s: number) => tiers.filter(n => s >= n).length
function row(cells: (string | number)[]) { return '| ' + cells.join(' | ') + ' |' }

function analytic() {
  const out: string[] = ['## Reachability (data only)', '', row(['char', 'L/V/T', 'legs', 'push', 'pull', 'core', 'all four?']), row(Array(7).fill('---'))]
  for (const c of characters) {
    const per = groups.map(g => open(c).filter(e => e.groups.includes(g)).map(e => e.id).join(', ') || '—')
    out.push(row([c.id, `${c.L}/${c.V}/${c.T}`, ...per, per.every(p => p !== '—') ? 'yes' : 'NO']))
  }
  return out
}

function main() {
  const out: string[] = []
  if (Object.keys(overrides).length) out.push(`**WHAT-IF overrides (in memory only): ${JSON.stringify(overrides)}**`, '')
  if (LOG) {
    const [ch, st, sd, th] = LOG.split(':')
    const run = simulate(characters.find(c => c.id === ch)!, strategies.find(s => s.name === st)!, Number(sd), profiles[th ?? 'typical'], th ?? 'typical', true)
    console.log(run.log!.join('\n')); return
  }
  out.push(...analytic(), '')
  const thinks = THINK === 'sweep' ? Object.keys(profiles) : [THINK]
  const all: Run[] = []
  for (const th of thinks) for (const s of strategies) for (const c of characters) for (let i = 1; i <= SEEDS; i++) {
    all.push(simulate(c, s, i * 7919 + 13, profiles[th], th))
  }
  for (const th of thinks) {
    out.push(`## Think profile: ${th} ${JSON.stringify(profiles[th])} — ${SEEDS} seeds per cell, dt ${DT.toFixed(1)} ms`, '')
    out.push(row(['char', 'strategy', 'active p10/p50/p90', 'min–max', 'sets p50', 'walk %', 'think %', 'lift %', 'busy %', '4/4 groups', 'fail/set', 'cross/run', 'score p10/p50/p90', 'exhausted', 'in 6–10 min']))
    out.push(row(Array(15).fill('---')))
    for (const s of strategies) for (const c of characters) {
      const rs = all.filter(r => r.think === th && r.strategy === s.name && r.char === c.id)
      const a = rs.map(r => r.activeMs), sc = rs.map(r => r.score), tot = a.reduce((x, y) => x + y, 0)
      const sum = (k: keyof Run) => rs.reduce((x, r) => x + (r[k] as number), 0)
      out.push(row([c.id, s.name, `${fmt(q(a, .1))} / ${fmt(q(a, .5))} / ${fmt(q(a, .9))}`, `${fmt(Math.min(...a))}–${fmt(Math.max(...a))}`,
        q(rs.map(r => r.sets), .5), pct(sum('walkMs'), tot), pct(sum('thinkMs'), tot), pct(sum('liftMs'), tot), pct(sum('busyMs'), tot),
        pct(rs.filter(r => r.groups === 4).length, rs.length), (sum('failures') / sum('sets')).toFixed(2),
        (sum('crossings') / rs.length).toFixed(2), `${q(sc, .1)} / ${q(sc, .5)} / ${q(sc, .9)}`,
        pct(rs.filter(r => r.finish === 'exhausted').length, rs.length),
        pct(rs.filter(r => r.activeMs >= 360000 && r.activeMs <= 600000).length, rs.length)]))
    }
    out.push('')
    out.push('### Titles reached (share of runs)', '', row(['strategy', ...titles.map((t, i) => `${t} (${i ? '≥' + tiers[i - 1] : '<' + tiers[0]})`)]), row(Array(6).fill('---')))
    for (const s of strategies) {
      const rs = all.filter(r => r.think === th && r.strategy === s.name)
      out.push(row([s.name, ...titles.map((_, i) => pct(rs.filter(r => tier(r.score) === i).length, rs.length))]))
    }
    const rs = all.filter(r => r.think === th)
    out.push(row(['ALL', ...titles.map((_, i) => pct(rs.filter(r => tier(r.score) === i).length, rs.length))]))
    out.push('', `Score range over all ${rs.length} runs: ${Math.min(...rs.map(r => r.score))} … ${Math.max(...rs.map(r => r.score))} (scoreLimit ${scoreLimit}); active time ${fmt(Math.min(...rs.map(r => r.activeMs)))} … ${fmt(Math.max(...rs.map(r => r.activeMs)))}`)
    const in610 = rs.filter(r => r.activeMs >= 360000 && r.activeMs <= 600000).length
    out.push(`Runs inside 6–10 min: ${in610}/${rs.length} (${pct(in610, rs.length)}); median ${fmt(q(rs.map(r => r.activeMs), .5))}`, '')
  }
  console.log(out.join('\n'))
  if (JSON_OUT) {
    writeFileSync(JSON_OUT, JSON.stringify({ overrides, seeds: SEEDS, runs: all.map(({ log: _l, ...r }) => r) }))
  }
}
main()
