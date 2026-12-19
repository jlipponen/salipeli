import { describe, expect, it } from 'vitest'
import { drain, exercises, maxKg, mulberry32, reach, replay, risk, scoreLimit, strain } from '../shared/scoring'
import { characters, groups } from '../shared/types'
import type { Action, Character, Lift } from '../shared/types'
import b from '../shared/balance.json'

const tuula = characters.find(c => c.id === 'tuula')!
const make = characters.find(c => c.id === 'make')!
const squat = exercises.find(e => e.id === 'squat')!
const byId = (id: string) => exercises.find(e => e.id === id)!
const lift = (changes: Partial<Lift> = {}): Lift => ({
  kind: 'lift', at: 0, exercise: 'squat', kg: 85, reps: 8, success: true, viewers: 0, ...changes
})
const roar = (at: number): Action => ({ kind: 'roar', at })
const run = (actions: Action[], now = actions.at(-1)?.at ?? 0) => replay(tuula, actions, now)

describe('equipment, odds and seeded draws', () => {
  it('keeps exercise ids unique and a full workout possible for each character', () => {
    expect(new Set(exercises.map(e => e.id)).size).toBe(exercises.length)
    for (const e of exercises) {
      expect(e.groups.length).toBeGreaterThan(0)
      expect(e.groups.every(g => groups.includes(g))).toBe(true)
      expect(e.base > 0 && e.c > 0 && e.k > 0 && e.s >= 0).toBe(true)
    }
    for (const c of characters) {
      const reachable = exercises.filter(e => reach(c, e) === 'open').flatMap(e => e.groups)
      expect(new Set(reachable)).toEqual(new Set(groups))
    }
    expect(exercises.find(e => e.id === 'crunch')).toMatchObject({ station: 'cable', mobility: 1, groups: ['core'] })
  })

  it('matches Tuula’s worked squat example, without rounding the intermediate values', () => {
    expect(maxKg(tuula, squat)).toBe(100)
    // 85 % of capacity × (1 + 7 × .07) for eight reps × (1 + .25 × 5/9) for skill 5 of 10.
    const s = 0.85 * (1 + 7 * b.repStrain) * (1 + b.skillStrain * 5 / 9)
    expect(strain(tuula, squat, 85, 8, b.maxEnergy, 0)).toBeCloseTo(s, 12)
    expect(risk(tuula, squat, 85, 8, b.maxEnergy, 0)).toBeCloseTo(0.5 + 0.5 * Math.log(s / b.strainEven) / Math.log(b.strainDoom / b.strainEven), 12)
    const result = run([lift()])
    expect(result.points).toBe(68)
    expect(result.energy).toBeCloseTo(b.maxEnergy - 8.64)
    expect(result.score).toBe(75) // 68 × (1 + .25 − .15)
  })

  it('makes light work certain and puts Raudo’s even chances at a 150 kg bench and a 200 kg squat', () => {
    const bench = byId('bench')
    for (let reps = 1; reps <= b.maxReps; reps++) if (reps <= 8) expect(risk(make, bench, 20, reps, b.maxEnergy, 0)).toBe(0)
    expect(risk(make, bench, 150, 1, b.maxEnergy, 0)).toBeCloseTo(.5, 1)
    expect(risk(make, squat, 200, 1, b.maxEnergy, 0)).toBeCloseTo(.5, 1)
    expect(risk(make, squat, 70, 1, b.maxEnergy, 0)).toBeLessThan(.12)
    expect(replay(make, [lift({ kg: 200, reps: 1 })], 0).points).toBeGreaterThan(0)
  })

  it('weighs a small weight step lightly and every extra rep clearly', () => {
    const snatch = byId('snatch')
    for (const c of characters) {
      const a = risk(c, snatch, 60, 1, b.maxEnergy, 0), z = risk(c, snatch, 62.5, 1, b.maxEnergy, 0)
      if (a > 0 && z < 1) expect(z - a, c.id).toBeLessThan(.05)
      // At the panel's starting weight, eight reps instead of one add at least ten points of risk.
      const kg = Math.floor(maxKg(c, squat) * b.startLoad / b.kgStep) * b.kgStep
      expect(risk(c, squat, kg, 8, b.maxEnergy, 0) - risk(c, squat, kg, 1, b.maxEnergy, 0), c.id).toBeGreaterThan(.1)
    }
  })

  it('combines load and reps with fatigue, the mobility edge and the boost', () => {
    const at = (c: Character, energy = b.maxEnergy, boost = 0) => strain(c, squat, 75, 8, energy, boost)
    const base = at(tuula)
    expect(at(tuula, 0.25 * b.maxEnergy) / base).toBeCloseTo((1 + b.skillStrain * 5 / 9 + 0.1 * b.fatigueStrain) / (1 + b.skillStrain * 5 / 9))
    expect(at({ ...tuula, L: 4 }) / base).toBeCloseTo((1 + b.skillStrain * 5 / 9 + b.mobilityEdge) / (1 + b.skillStrain * 5 / 9))
    expect(at(tuula, b.maxEnergy, 1)).toBeLessThan(base)
    expect(risk(tuula, squat, 300, 1, b.maxEnergy, 1)).toBe(1)
  })

  it('never fails trivial sets, never lets doomed ones succeed, and changes the odds at every step in between', () => {
    for (const c of characters) for (const e of exercises) {
      for (const [energy, boost] of [[1,0],[b.maxEnergy,1],[b.maxEnergy,0]]) {
        const odds = (kg:number,reps:number) => risk(c,e,kg,reps,energy,boost)
        for (let kg=0;kg<=maxKg(c,e)*2.5;kg+=b.kgStep) {
          for (let reps=1;reps<=b.maxReps;reps++) {
            const p=odds(kg,reps), s=strain(c,e,kg,reps,energy,boost)
            if (s <= b.strainZero) { if (p !== 0) throw new Error(`Trivial set can fail: ${c.id} ${e.id} ${kg} kg × ${reps}`); continue }
            if (s >= b.strainDoom) { if (p !== 1) throw new Error(`Doomed set can succeed: ${c.id} ${e.id} ${kg} kg × ${reps}`); continue }
            if (p<=0 || p>=1 || kg>0 && p<=odds(kg-b.kgStep,reps) || reps>1 && p<=odds(kg,reps-1)) {
              throw new Error(`Non-increasing odds: ${c.id} ${e.id} ${kg} kg × ${reps}, energy ${energy}, boost ${boost}`)
            }
          }
        }
      }
    }
  })

  it('keeps deadlift and squat open to everyone, with more strain per missing flexibility point', () => {
    expect(exercises.filter(e => e.stiff === 'risk').map(e => e.id).sort()).toEqual(['deadlift', 'squat'])
    expect(exercises.filter(e => e.stiff === 'fail').map(e => e.id).sort()).toEqual(['jerk', 'snatch'])
    // Make (L 2): deadlift needs 3, squat 4.
    expect(reach(make, byId('deadlift'))).toBe('stiff')
    expect(reach(make, squat)).toBe('stiff')
    const kg = Math.floor(maxKg(make, squat) * .6 / b.kgStep) * b.kgStep, odds = (L: number) => risk({ ...make, L }, squat, kg, 8, b.maxEnergy, 0)
    // Two points short, exactly enough (the edge) and more than enough.
    expect(odds(2)).toBeGreaterThan(odds(4))
    expect(odds(4)).toBeGreaterThan(odds(5))
    expect(b.stiffStrain).toBeGreaterThan(b.mobilityEdge)
    // Every move is selectable; missing mobility only raises the odds.
    expect(reach(make, byId('overhead'))).toBe('stiff')
  })

  it('makes a 25 kg snatch doable for everyone but punishes stiffness on heavy technical lifts', () => {
    for (const c of characters) for (const id of ['snatch', 'jerk']) {
      const e = byId(id)
      expect(reach(c, e)).toBe(c.L >= e.mobility ? 'open' : 'unbendable')
      expect(risk(c, e, b.techniqueBarKg, 1, b.maxEnergy, 0)).toBeLessThan(.08)
      if (c.L < e.mobility) expect(risk(c, e, 2 * b.techniqueBarKg, 1, b.maxEnergy, 0)).toBeGreaterThan(risk({ ...c, L: 10 }, e, 2 * b.techniqueBarKg, 1, b.maxEnergy, 0))
    }
  })

  it('reproduces the Mulberry32 reference stream independently per run', () => {
    const draws = (seed: number) => {
      const random = mulberry32(seed)
      return Array.from({ length: 5 }, () => random() * 2 ** 32)
    }
    expect(draws(1)).toEqual([2693262067, 11749833, 2265367787, 4213581821, 4159151403])
    expect(draws(0)).not.toEqual(draws(1))
    expect(draws(-1)).toEqual(draws(0xffffffff))
  })
})

describe('workout score', () => {
  it('starts neutral, accounts for a miss, and never mutates an earlier replay', () => {
    const start = run([])
    const miss = run([lift({ success: false })])
    expect(miss).toMatchObject({ points: -34, score: -34, multiplier: 1, unbalanced: false })
    expect(miss.energy).toBeCloseTo(b.maxEnergy - 8.64 * 1.2)
    expect(start).toEqual({ score: 0, points: 0, fines: 0, energy: b.maxEnergy, show: 0, multiplier: 1,
      coverage: { legs: 0, push: 0, pull: 0, core: 0 }, unbalanced: false, boost: 0, expires: 0, exhausted: false, lost: 0, roars: 0 })
    expect(miss.coverage).toEqual(start.coverage)
  })

  it('rounds only the total, including a mathematically exact half-point tie', () => {
    const twist = run([lift({ exercise: 'twist', kg: 10, reps: 15 })])
    expect(twist.points).toBeCloseTo(35)
    expect(twist.score).toBe(39) // 35 × 1.1 = 38.5
    const small = lift({ kg: 2.5, reps: 1 })
    const result = run([small, { ...small, at: 500 + b.minGapMs }])
    expect(result.points).toBe(0.5)
    expect(result.score).toBe(1)
  })

  it('credits half sets, requires a full set per group, and does not penalise a 50/50 split', () => {
    const dead = lift({ exercise: 'deadlift', kg: 60, reps: 1 })
    expect(run([dead])).toMatchObject({ coverage: { pull: 0.5, core: 0.5 }, unbalanced: false, multiplier: 1 })
    const pair = [dead, { ...dead, at: 500 + b.minGapMs }]
    expect(run(pair)).toMatchObject({ multiplier: 1.5, score: 17 })
    const result = run([...pair, lift({ at: 3000, kg: 60, reps: 1 }), lift({ at: 4500, exercise: 'bench', kg: 60, reps: 1 })])
    expect(result).toMatchObject({ multiplier: 2, points: 24.5, score: 49, unbalanced: false })
  })

  it('uses successful kg × reps, not set counts, for imbalance', () => {
    const actions: Action[] = [lift({ kg: 50, reps: 4 }), lift({ at: 3000, exercise: 'bench', kg: 50, reps: 1 }),
      lift({ at: 4500, exercise: 'row', kg: 50, reps: 1 }), lift({ at: 6000, exercise: 'twist', kg: 25, reps: 2 }),
      lift({ at: 8000, exercise: 'bench', kg: 100, reps: 2, success: false })]
    expect(run(actions)).toMatchObject({ unbalanced: true, multiplier: 1.85 })
  })

  it('leaves audience reactions and fines outside the workout multiplier', () => {
    expect(run([lift({ kg: 87.5, viewers: 3 })]).show).toBe(0)
    expect(run([lift({ kg: 90, viewers: 3 }), { kind: 'cross', at: 4000 }]))
      .toMatchObject({ points: 72, show: 150, fines: 100, score: 129 })
    expect(run([lift({ exercise: 'bench', kg: 80, viewers: 2 })]).show).toBe(150)
    expect(run([lift({ kg: 100, success: false, viewers: 3 }), { kind: 'plate', at: 4000 }]))
      .toMatchObject({ points: -40, show: -75, fines: 25, score: -140 })
  })
})

describe('active time, boosts and recovery', () => {
  it('uses set start time for the single-use discount, even on failure', () => {
    expect(run([roar(0)], 59999)).toMatchObject({ boost: 1, expires: 60000 })
    expect(run([roar(0)], 59999).energy).toBeCloseTo(b.maxEnergy - 5 - drain(59999))
    expect(run([roar(0)], 60000)).toMatchObject({ boost: 0, expires: 0 })
    const actions = [roar(0), lift({ at: 59999.5, success: false })]
    expect(run(actions)).toMatchObject({ boost: 0, expires: 0 })
    expect(run(actions).energy).toBeCloseTo(b.maxEnergy - 5 - 8.64 * 1.2 * 0.85 - drain(59999.5))
    expect(run([...actions, lift({ at: 65000 })]).energy).toBeCloseTo(b.maxEnergy - 5 - 8.64 * 1.2 * 0.85 - 8.64 - drain(65000))
    expect(run([roar(0), lift({ at: 60000 })]).energy).toBeCloseTo(b.maxEnergy - 5 - 8.64 - drain(60000))
  })

  it('refreshes rather than stacks, with half benefits within three minutes of the last roar', () => {
    expect(run([roar(0), roar(100)])).toMatchObject({ boost: 0.5, expires: 60100 })
    expect(run([roar(0), roar(100)]).energy).toBeCloseTo(b.maxEnergy - 10 - drain(100))
    expect(run([roar(0), roar(179999), lift({ at: 180000 })]).energy).toBeCloseTo(b.maxEnergy - 10 - 8.64 * 0.925 - drain(180000))
    expect(run([roar(0), roar(100), roar(180099)]).boost).toBe(0.5)
    expect(run([roar(0), roar(180000)]).boost).toBe(1)
  })

  it('has no energy top-up and allows only the last action to exhaust the player', () => {
    expect(() => run([lift(), { kind: 'shake', at: 4000 } as unknown as Action])).toThrow('Unknown action')
    const heavy = 0.8 * 15 * (b.energyBase + 1.25) * b.failureCost
    const spent = Array.from({ length: Math.ceil(b.maxEnergy / heavy) }, (_, i) => lift({ at: i * 8500, kg: 125, reps: 15, success: false }))
    expect(run(spent).energy).toBe(0)
    const after = spent.length * 8500
    for (const a of [roar(after), lift({ at: after })]) {
      expect(() => run([...spent, a])).toThrow()
    }
    expect(run([roar(0), roar(1), roar(2)]).roars).toBe(3)
    expect(() => run([roar(0), roar(1), roar(2), roar(3)])).toThrow('No roars left')
  })

  it('costs a quarter of a positive score when the tank runs dry, judged by the log and not the clock', () => {
    // A heavy last set that overdraws the tank.
    // Back-to-back sets, then a last set just long enough to overdraw what is left.
    const sets = (k: number) => Array.from({ length: k }, (_, i) => lift({ at: i * 8500, kg: 60, reps: 15 }))
    const left = (log: Action[]) => { try { return run(log).energy } catch { return -1 } }
    const last = (k: number, reps: number) => [...sets(k), lift({ at: k * 8500, kg: 125, reps, success: false })]
    let k = 0, r = 0
    while (left(sets(k + 1)) > 0) k++
    // If the steady drain would empty the tank before another set starts, overdraw one set earlier.
    if (left(last(k, 1)) < 0) k--
    while (left(last(k, ++r)) > 0);
    const finished = run(sets(k)), dry = run(last(k, r))
    expect(dry).toMatchObject({ exhausted: true, energy: 0 })
    expect(dry.lost).toBeCloseTo((dry.points * dry.multiplier + dry.show - dry.fines) * b.exhaustionPenalty)
    expect(dry.score).toBe(Math.round(dry.points * dry.multiplier * (1 - b.exhaustionPenalty)))
    expect(finished).toMatchObject({ exhausted: false, lost: 0 })
    // The steady drain: the server's wall clock may empty the tank without it counting as exhaustion.
    const empty = b.maxEnergy / b.drainPerSecond * 1000, one = [lift()]
    expect(run(one, empty + 60000)).toMatchObject({ energy: 0, exhausted: false })
    const out: Action = { kind: 'out', at: empty }
    expect(run([...one, out], empty + 60000).exhausted).toBe(true)
    expect(() => run([...one, { ...out, at: 60000 }])).toThrow('Not exhausted')
    expect(() => run([...one, out, roar(empty)])).toThrow('Workout already over')
    // A failed workout is not made worse.
    expect(run([lift({ success: false, at: 0 }), out], empty).lost).toBe(0)
  })

  it('drains energy steadily with active time, and nothing works once the tank is empty', () => {
    expect(b.drainPerSecond).toBeGreaterThan(0)
    expect(run([], 60000).energy).toBeCloseTo(b.maxEnergy - 60 * b.drainPerSecond)
    const empty = b.maxEnergy / b.drainPerSecond * 1000
    expect(run([], empty).energy).toBe(0)
    expect(run([], empty * 2).energy).toBe(0)
    expect(() => run([roar(empty)])).toThrow('Workout already over')
    expect(() => run([roar(empty - 1000)])).not.toThrow()
    // A later server clock (pauses included) lowers only the final energy, never the score.
    const actions = [lift({ at: 30000 })]
    expect(run(actions, 30000).score).toBe(run(actions, 900000).score)
  })
})

describe('replay validation', () => {
  it('rejects malformed or out-of-range lifts, accepting the exact load cap and every move for everyone', () => {
    const invalid = [
      { exercise: 'unknown' }, { exercise: 'snatch' }, { kg: -2.5 }, { kg: 86 }, { kg: b.weightLimitKg + b.kgStep },
      { kg: NaN }, { kg: Infinity }, { kg: '85' }, { reps: 0 }, { reps: 16 }, { reps: 1.5 }, { reps: '8' },
      { success: 1 }, { viewers: -1 }, { viewers: 4 }, { viewers: 1.5 }, { viewers: null }
    ]
    for (const patch of invalid) expect(() => run([{ ...lift(), ...patch } as Lift])).toThrow()
    // Any weight up to the sanity limit may be tried; a doomed set can only fail, and absurd loads score no more.
    for (const kg of [0, 125, 400, b.weightLimitKg]) expect(() => run([lift({ kg, reps: 15, success: false })])).not.toThrow()
    expect(() => run([lift({ kg: 400, reps: 1 })])).toThrow('Impossible set')
    expect(run([lift({ kg: 0, reps: 8 })]).points).toBe(0)
    expect(run([lift({ kg: 400, success: false })]).points).toBe(run([lift({ kg: b.maxLoad * 100, success: false })]).points)
    expect(() => replay(make, [lift({ exercise: 'overhead', kg: 25 })], 0)).not.toThrow()
    expect(() => replay(make, [lift({ exercise: 'twist', kg: 25 })], 0)).not.toThrow()
  })

  it('replays both possible outcomes even with severe mobility penalties', () => {
    expect(replay(make, [lift({ kg: 110 })], 0).points).toBeGreaterThan(0)
    expect(replay(make, [lift({ exercise: 'deadlift', kg: 100, success: false })], 0).points).toBeLessThan(0)
    for (const exercise of ['snatch', 'jerk']) {
      const miss = lift({ exercise, kg: 50, reps: 2, success: false, viewers: 3 })
      expect(replay(make, [{ ...miss, success: true }], 0).points).toBeGreaterThan(0)
      // A normal failed set: energy at the failure rate, half points lost, embarrassment, plate allowed.
      const result = replay(make, [miss, { kind: 'plate', at: 1000 }], 1000)
      const e = byId(exercise), load = 50 / maxKg(make, e)
      expect(result.energy).toBeCloseTo(b.maxEnergy - e.c * 2 * (b.energyBase + load) * b.failureCost - drain(1000))
      expect(result.points).toBeCloseTo(e.k * 50 / e.base * 2 * b.pointsPerRep * b.failedPoints)
      expect(result.show).toBe(load >= b.showLoad ? -3 * b.embarrassment : 0)
      expect(result.fines).toBe(b.plateFine)
    }
    const jonna = characters.find(c => c.id === 'jonna')!
    expect(replay(jonna, [lift({ exercise: 'snatch', kg: 30, reps: 2 })], 0).points).toBeGreaterThan(0)
  })

  it('rejects malformed logs, impossible clocks and overlapping sets while permitting start-time previews', () => {
    for (const log of [null, {}, [null], [{ kind: 'bonus', at: 0 }], new Array(b.maxActions + 1).fill(roar(0))]) {
      expect(() => replay(tuula, log as Action[], 0)).toThrow()
    }
    for (const time of [-1, Infinity, NaN]) {
      expect(() => run([], time)).toThrow()
      expect(() => run([roar(time)], 1000)).toThrow()
    }
    expect(() => run([roar(1000)], 999)).toThrow()
    expect(() => run([roar(2), roar(1)], 3)).toThrow()
    expect(() => run([lift(), roar(3999)])).toThrow()
    expect(() => run([lift(), lift({ at: 3999 })])).toThrow()
    expect({ ...run([lift()], 0), energy: 0 }).toEqual({ ...run([lift()], 4000), energy: 0 })
    expect(run([lift()], 0).energy - run([lift()], 4000).energy).toBeCloseTo(drain(4000))
  })

  it('checks crossing cooldown and at most one plate immediately following a completed miss', () => {
    const cross: Action = { kind: 'cross', at: 0 }
    expect(() => run([cross, { ...cross, at: 2999 }])).toThrow()
    expect(run([cross, { ...cross, at: 3000 }]).fines).toBe(200)
    const miss = lift({ success: false }), plate: Action = { kind: 'plate', at: 4000 }
    expect(() => run([miss, { ...plate, at: 3999 }])).toThrow()
    expect(() => run([plate])).toThrow()
    expect(() => run([lift(), plate])).toThrow()
    expect(() => run([miss, plate, plate])).toThrow()
    expect(() => run([miss, roar(4000), plate])).toThrow()
  })

  it('bounds even repeated three-viewer show-off singles and a final heavy set', () => {
    expect(Number.isSafeInteger(scoreLimit)).toBe(true)
    // Three full houses fit in one cooldown window; more would be rejected.
    const step = Math.ceil(b.viewerWindowMs / 3) + 1
    for (const c of characters) {
      for (const e of exercises.filter(e => reach(c, e) === 'open' || reach(c, e) === 'stiff')) {
        const max = maxKg(c, e)
        const kg = Math.ceil(b.showLoad * max / b.kgStep) * b.kgStep
        const single = lift({ exercise: e.id, kg, reps: 1, viewers: b.maxViewers })
        const singles = (n: number) => Array.from({ length: n }, (_, i): Action => ({ ...single, at: i * step }))
        // Energy only falls as singles are added: binary-search the first count that leaves 2 or less
        // (an exhausted log throws), instead of replaying an ever-growing log once per single.
        const spent = (n: number) => { try { return replay(c, singles(n), n * step).energy <= 2 } catch { return true } }
        let lo = 0, hi = 1
        while (!spent(hi)) hi *= 2
        while (lo < hi) { const mid = (lo + hi) >> 1; if (spent(mid)) hi = mid; else lo = mid + 1 }
        const actions = singles(lo), at = lo * step
        // The heaviest finale that can still succeed: the scored load cap, with as many reps as the odds allow.
        const top = Math.floor(b.maxLoad * max / b.kgStep) * b.kgStep, before = replay(c, actions, at)
        let reps = b.maxReps
        while (reps > 1 && risk(c, e, top, reps, before.energy, before.boost) >= 1) reps--
        actions.push({ ...single, at, kg: top, reps, viewers: 0, success: risk(c, e, top, reps, before.energy, before.boost) < 1 })
        const result = replay(c, actions, at)
        expect(result.energy).toBe(0)
        expect(result.score).toBeLessThanOrEqual(scoreLimit)
      }
    }
  })

  it('needs a pause between sets, so a log cannot be compressed', () => {
    const quick = lift({ kg: 40, reps: 1 })
    expect(() => run([quick, { ...quick, at: 500 + b.minGapMs - 1 }])).toThrow('Sets too close together')
    expect(() => run([quick, { ...quick, at: 500 + b.minGapMs }])).not.toThrow()
    // Other actions do not count as sets.
    expect(() => run([quick, roar(600)])).not.toThrow()
  })

  it('limits the audience of any cooldown window to the crowd, and caps applause', () => {
    const show = (i: number, viewers = 3) => lift({ at: i * 2000, kg: 90, reps: 1, viewers })
    const many = (n: number) => Array.from({ length: n }, (_, i) => show(i))
    expect(() => run(many(Math.floor(b.viewerPool / 3)))).not.toThrow()
    expect(() => run(many(Math.floor(b.viewerPool / 3) + 1))).toThrow('Too many viewers')
    // The cooldown passes: the same crowd may watch again.
    expect(() => run([...many(3), lift({ at: b.viewerWindowMs + 1, kg: 90, reps: 1, viewers: 3 })])).not.toThrow()
    // Applause stops growing at the cap, while embarrassment is never capped.
    const c = replay(characters.find(x => x.id === 'make')!, Array.from({ length: 30 }, (_, i) =>
      lift({ at: i * (b.viewerWindowMs + 1), exercise: 'snatch', kg: 80, reps: 1, viewers: 3 })), 700000)
    expect(c.show).toBe(b.showCap)
    expect(replay(tuula, [lift({ kg: 90, viewers: 3 }), lift({ at: 20000, kg: 90, viewers: 3, success: false })], 20000).show).toBe(150 - 75)
  })
})
