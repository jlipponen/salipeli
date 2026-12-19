import b from './balance.json'
import equipment from './equipment.json'
import { characters, groups } from './types'
import type { Action, Character, Exercise, Lift, Result } from './types'

export const exercises = equipment as Exercise[]
const byId = new Map(exercises.map(e => [e.id, e]))
// Smaller than any gameplay increment; absorb binary drift at zero and half-point ties.
const tolerance = 1e-9

export function maxKg(c: Character, e: Exercise): number {
  const bonus = e.id === 'squat' ? Math.max(0, c.V - 5) * b.squatBonusPerPointAboveFive : 0
  return e.base * (b.baseStrength + b.strengthPerPoint * c.V + bonus)
}

/**
 * How flexibility meets an exercise: 'open' (L ≥ mobility), 'stiff' (short, extra risk),
 * 'unbendable' (severe mobility penalty) or 'locked' (short, not selectable).
 */
export type Reach = 'open' | 'stiff' | 'unbendable' | 'locked'
export function reach(c: Character, e: Exercise): Reach {
  if (c.L >= e.mobility) return 'open'
  return e.stiff === 'risk' ? 'stiff' : e.stiff === 'fail' ? 'unbendable' : 'locked'
}

export function risk(c: Character, e: Exercise, kg: number, reps: number, energy: number, boost: number): number {
  const load = kg / maxKg(c, e)
  // Technical lifts (snatch, jerk) only punish stiffness above a technique bar: 25 kg is doable for everyone,
  // and the full mobility penalty and risk floor return by twice that.
  const severity = e.stiff === 'fail' ? Math.min(1, Math.max(0, kg / b.techniqueBarKg - 1)) : 1
  const technique = b.skillRisk * (b.maxSkill - c.T) / (b.maxSkill - 1)
    + (c.L === e.mobility ? b.mobilityRisk : 0)
    + Math.max(0, e.mobility - c.L) * b.stiffRisk * severity
  // Short, light squat and Olympic-lift sets expose less of the lifter's technique and mobility penalty.
  const exposure = e.id === 'squat' || e.stiff === 'fail' ? Math.min(1, load * (0.5 + reps / b.safeReps)) : 1
  const chance = technique * exposure
    + Math.min(0, load - b.safeLoad) * b.warmupRisk
    + Math.max(0, load - b.safeLoad) * b.overloadRisk
    + Math.max(0, b.fatigueAt - energy / b.maxEnergy) * b.fatigueRisk
    + (reps - b.safeReps) * b.repRisk
    - b.boostRiskReduction * boost
  // Sloping bounds keep both controls meaningful even for boosted or exhausted athletes.
  const effort = load * b.warmupRisk + (reps - 1) * b.repRisk
  const peak = b.maxLoad * b.warmupRisk + (b.maxReps - 1) * b.repRisk
  const floor = reach(c, e) === 'unbendable' ? b.riskFloor + (b.stiffFloor - b.riskFloor) * severity : b.riskFloor
  return Math.min(b.riskCeiling - (peak - effort) / 2, Math.max(floor + effort / 2, chance))
}

/** Energy lost just by being in the gym, for `ms` of active time. */
export const drain = (ms: number) => b.drainPerSecond * ms / 1000

export function mulberry32(seed: number): () => number {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let n = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    n ^= n + Math.imul(n ^ (n >>> 7), 61 | n)
    return ((n ^ (n >>> 14)) >>> 0) / 4294967296
  }
}

function checkedExercise(c: Character, lift: Lift): Exercise {
  const e = byId.get(lift.exercise)
  if (!e || reach(c, e) === 'locked') throw new Error('Unavailable exercise')
  if (!Number.isFinite(lift.kg) || lift.kg <= 0 || lift.kg % b.kgStep !== 0 || lift.kg > b.maxLoad * maxKg(c, e)) {
    throw new Error('Invalid weight')
  }
  if (!Number.isInteger(lift.reps) || lift.reps < 1 || lift.reps > b.maxReps) throw new Error('Invalid repetitions')
  if (!Number.isInteger(lift.viewers) || lift.viewers < 0 || lift.viewers > b.maxViewers) throw new Error('Invalid audience')
  if (typeof lift.success !== 'boolean') throw new Error('Invalid outcome')
  return e
}

// Times may include fractional milliseconds from the game's active clock. A set
// commits at its start, but locks out all subsequent actions until its last rep.
export function replay(c: Character, actions: Action[], now: number): Result {
  if (!Number.isFinite(now) || now < 0 || now > Number.MAX_SAFE_INTEGER) throw new Error('Invalid clock')
  if (!Array.isArray(actions) || actions.length > b.maxActions) throw new Error('Invalid log')

  let energy = b.maxEnergy
  let points = 0, show = 0, fines = 0
  const coverage = { legs: 0, push: 0, pull: 0, core: 0 }
  const volume = { legs: 0, push: 0, pull: 0, core: 0 }
  let totalVolume = 0
  let nextAt = 0, lastCross = -Infinity, lastRoar = -Infinity
  let boost = 0, expires = 0
  let mayDropPlate = false
  let clock = 0

  for (const a of actions) {
    if (!a || !Number.isFinite(a.at) || a.at < nextAt || a.at > now) throw new Error('Invalid action time')
    // Energy also drains steadily with active time; an action after the tank ran dry is invalid.
    energy -= drain(a.at - clock)
    clock = a.at
    if (energy < tolerance) throw new Error('Workout already over')
    nextAt = a.at
    switch (a.kind) {
      case 'lift': {
        const e = checkedExercise(c, a)
        nextAt += a.reps * b.repMs
        const load = a.kg / maxKg(c, e)
        const cost = e.c * a.reps * (b.energyBase + load)
        const discount = a.at < expires ? boost * b.boostDiscount : 0
        energy -= cost * (a.success ? 1 : b.failureCost) * (1 - discount)
        boost = expires = 0

        const basePoints = e.k * (a.kg / e.base) * a.reps * b.pointsPerRep
        points += basePoints * (a.success ? 1 : b.failedPoints)
        if (e.s > 0 && load >= b.showLoad) {
          show += a.viewers * (a.success ? b.showPoints * e.s : -b.embarrassment)
        }
        if (a.success) {
          // Coverage counts sets; dominance compares actual successful kg × reps.
          const work = a.kg * a.reps
          totalVolume += work
          for (const group of e.groups) {
            coverage[group] += 1 / e.groups.length
            volume[group] += work / e.groups.length
          }
        }
        break
      }
      case 'roar':
        energy -= b.roarCost
        boost = a.at - lastRoar < b.hoarseMs ? b.hoarseBoost : 1
        expires = a.at + b.boostMs
        lastRoar = a.at
        break
      case 'cross':
        if (a.at - lastCross < b.cooldownMs) throw new Error('Crossing on cooldown')
        fines += b.fine
        lastCross = a.at
        break
      case 'plate':
        if (!mayDropPlate) throw new Error('No dropped plate')
        fines += b.plateFine
        break
      default:
        throw new Error('Unknown action')
    }
    mayDropPlate = a.kind === 'lift' && !a.success
    // A final set may overdraw; floating-point dust must not buy another set.
    if (energy < tolerance) energy = 0
  }

  // Drain up to `now` (the server's clock may run ahead of the game's active time: it only lowers energy).
  if (energy > 0) energy = Math.max(0, energy - drain(Math.max(0, now - clock)))
  if (energy < tolerance) energy = 0
  if (now >= expires || energy === 0) boost = expires = 0
  const covered = groups.filter(g => coverage[g] >= 1).length
  const unbalanced = groups.some(g => volume[g] > totalVolume * b.dominanceShare)
  const multiplier = 1 + b.coverageBonus * covered - (unbalanced ? b.imbalancePenalty : 0)
  const score = Math.round(points * multiplier + show - fines + tolerance) || 0
  return { score, energy, points, show, fines, multiplier, coverage, unbalanced, boost, expires }
}

// Upper bound, not a target: assume a full free boost and dream multiplier on
// every set. Points per energy peak at max load; applause per energy peaks at
// the lightest show-off single. Allow one extra whole set to cross exhaustion.
function upperBound(): number {
  const dream = 1 + groups.length * b.coverageBonus
  let bestRate = 0, lastSet = 0
  for (const c of characters) {
    for (const e of exercises) {
      if (reach(c, e) === 'locked') continue
      const perRep = dream * e.k * b.maxLoad * maxKg(c, e) / e.base * b.pointsPerRep
      const applause = e.s * b.showPoints * b.maxViewers
      const cost = e.c * (1 - b.boostDiscount)
      const rate = perRep / (cost * (b.energyBase + b.maxLoad)) + applause / (cost * (b.energyBase + b.showLoad))
      bestRate = Math.max(bestRate, rate)
      lastSet = Math.max(lastSet, b.maxReps * perRep + applause)
    }
  }
  return Math.ceil(b.maxEnergy * bestRate + lastSet)
}

export const scoreLimit = upperBound()
