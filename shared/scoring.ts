import b from './balance.json'
import equipment from './equipment.json'
import { characters, groups } from './types'
import type { Action, Character, Exercise, Lift, Result } from './types'

export const exercises = equipment as Exercise[]
const byId = new Map(exercises.map(e => [e.id, e]))
// Smaller than any gameplay increment; absorb binary drift at zero and half-point ties.
const tolerance = 1e-9

/** Capacity: about an even chance for a single (before technique and fatigue). */
export function maxKg(c: Character, e: Exercise): number {
  // Raw strength above average shows most on the big barbell lifts (`power`).
  return e.base * (b.baseStrength + b.strengthPerPoint * c.V + Math.max(0, c.V - 5) * (e.power ?? 0))
}

/**
 * How flexibility meets an exercise: 'open' (L ≥ mobility), 'stiff' (short: more strain per missing point) or
 * 'unbendable' (technical lifts: a larger penalty above the technique bar). Every move is always selectable.
 */
export type Reach = 'open' | 'stiff' | 'unbendable'
export function reach(c: Character, e: Exercise): Reach {
  if (c.L >= e.mobility) return 'open'
  return e.stiff === 'fail' ? 'unbendable' : 'stiff'
}

/**
 * How hard a set is: relative load × a reps factor × technique, mobility and fatigue (boost eases it).
 * 1 ≈ a single at capacity for an average lifter.
 */
export function strain(c: Character, e: Exercise, kg: number, reps: number, energy: number, boost: number): number {
  // Olympic lifts: most of the technique bar does not count, so 25 kg is doable for everyone;
  // stiffness only bites above the bar and fully by twice its weight.
  const olympic = e.stiff === 'fail'
  const counted = olympic ? kg - b.barShare * Math.min(kg, b.techniqueBarKg) : kg
  const severity = olympic ? Math.min(1, Math.max(0, kg / b.techniqueBarKg - 1)) : 1
  const missing = Math.max(0, e.mobility - c.L)
  const form = 1 + b.skillStrain * (b.maxSkill - c.T) / (b.maxSkill - 1)
    + (c.L === e.mobility ? b.mobilityEdge : 0)
    + missing * (olympic ? b.unbendableStrain : b.stiffStrain) * severity
    + Math.max(0, b.fatigueAt - energy / b.maxEnergy) * b.fatigueStrain
    - b.boostStrain * boost
  return counted / maxKg(c, e) * (1 + (reps - 1) * b.repStrain) * form
}

/**
 * Failure probability. Zero for trivial sets, certain beyond `strainDoom`, and in between it grows with the
 * logarithm of strain: a step is judged relative to the set, so 2.5 kg matters little on a heavy bar,
 * and every extra rep counts for several percent.
 */
export function risk(c: Character, e: Exercise, kg: number, reps: number, energy: number, boost: number): number {
  const s = strain(c, e, kg, reps, energy, boost)
  if (s <= b.strainZero) return 0
  if (s >= b.strainDoom) return 1
  return s <= b.strainEven
    ? 0.5 * Math.log(s / b.strainZero) / Math.log(b.strainEven / b.strainZero)
    : 0.5 + 0.5 * Math.log(s / b.strainEven) / Math.log(b.strainDoom / b.strainEven)
}

/** Weight that still earns points and costs energy: no gain from absurd loads. */
const counted = (c: Character, e: Exercise, kg: number) => Math.min(kg, b.maxLoad * maxKg(c, e))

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
  if (!e) throw new Error('Unavailable exercise')
  // Any weight is allowed (even an absurd one): the odds take care of it.
  if (!Number.isFinite(lift.kg) || lift.kg < 0 || lift.kg % b.kgStep !== 0 || lift.kg > b.weightLimitKg) {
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
  let points = 0, applause = 0, embarrassment = 0, fines = 0
  const coverage = { legs: 0, push: 0, pull: 0, core: 0 }
  const volume = { legs: 0, push: 0, pull: 0, core: 0 }
  let totalVolume = 0
  let nextAt = 0, lastCross = -Infinity, lastRoar = -Infinity, lastLiftEnd = -Infinity
  const watched: { at: number; viewers: number }[] = []
  let boost = 0, expires = 0
  let mayDropPlate = false
  let clock = 0, roars = 0, exhausted = false

  for (const a of actions) {
    if (!a || !Number.isFinite(a.at) || a.at < nextAt || a.at > now) throw new Error('Invalid action time')
    // Energy also drains steadily with active time; an action after the tank ran dry is invalid.
    energy -= drain(a.at - clock)
    clock = a.at
    if (exhausted || energy < tolerance && a.kind !== 'out') throw new Error('Workout already over')
    nextAt = a.at
    switch (a.kind) {
      case 'lift': {
        const e = checkedExercise(c, a)
        const active = a.at < expires ? boost : 0
        if (a.at < lastLiftEnd + b.minGapMs) throw new Error('Sets too close together')
        // A set with no chance at all cannot have succeeded.
        if (a.success && risk(c, e, a.kg, a.reps, energy, active) >= 1) throw new Error('Impossible set')
        lastLiftEnd = a.at + a.reps * b.repMs
        // Each gym-goer watches again only after a cooldown, so the crowd bounds the audience in any window.
        if (a.viewers > 0) {
          while (watched.length && watched[0].at <= a.at - b.viewerWindowMs) watched.shift()
          watched.push({ at: a.at, viewers: a.viewers })
          if (watched.reduce((sum, w) => sum + w.viewers, 0) > b.viewerPool) throw new Error('Too many viewers')
        }
        nextAt += a.reps * b.repMs
        const load = a.kg / maxKg(c, e)
        const cost = e.c * a.reps * (b.energyBase + counted(c, e, a.kg) / maxKg(c, e))
        const discount = active * b.boostDiscount
        energy -= cost * (a.success ? 1 : b.failureCost) * (1 - discount)
        boost = expires = 0

        const basePoints = e.k * (counted(c, e, a.kg) / e.base) * a.reps * b.pointsPerRep
        points += basePoints * (a.success ? 1 : b.failedPoints)
        if (e.s > 0 && load >= b.showLoad) {
          if (a.success) applause += a.viewers * b.showPoints * e.s
          else embarrassment += a.viewers * b.embarrassment
        }
        if (a.success) {
          // Coverage counts sets; dominance compares actual successful kg × reps.
          const work = counted(c, e, a.kg) * a.reps
          totalVolume += work
          for (const group of e.groups) {
            coverage[group] += 1 / e.groups.length
            volume[group] += work / e.groups.length
          }
        }
        break
      }
      case 'roar':
        if (++roars > b.maxRoars) throw new Error('No roars left')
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
      case 'out':
        // Only a genuinely empty tank may end the workout this way.
        if (energy >= tolerance) throw new Error('Not exhausted')
        energy = 0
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
    if (energy < tolerance) { energy = 0; exhausted = true }
  }

  // Drain up to `now` (the server's clock may run ahead of the game's active time: it only lowers energy).
  if (energy > 0) energy = Math.max(0, energy - drain(Math.max(0, now - clock)))
  if (energy < tolerance) energy = 0
  if (now >= expires || energy === 0) boost = expires = 0
  // Applause is capped: it is cheap per energy, so it must not outweigh actual training.
  const show = Math.min(b.showCap, applause) - embarrassment
  const covered = groups.filter(g => coverage[g] >= 1).length
  const unbalanced = groups.some(g => volume[g] > totalVolume * b.dominanceShare)
  const multiplier = 1 + b.coverageBonus * covered - (unbalanced ? b.imbalancePenalty : 0)
  // Running dry instead of finishing costs a share of a positive total. Decided by the log alone: the server's
  // wall clock (pauses included) may drain the tank further without that counting as exhaustion.
  const total = points * multiplier + show - fines
  const lost = exhausted && total > 0 ? total * b.exhaustionPenalty : 0
  const score = Math.round(total - lost + tolerance) || 0
  return { score, energy, points, show, fines, multiplier, coverage, unbalanced, boost, expires, exhausted, lost, roars }
}

// Upper bound, not a target: assume a full free boost and dream multiplier on every set. Points per energy
// peak at max load. Applause is capped per run. Allow one extra whole set to cross exhaustion.
function upperBound(): number {
  const dream = 1 + groups.length * b.coverageBonus
  let bestRate = 0, lastSet = 0
  for (const c of characters) {
    for (const e of exercises) {
      const perRep = dream * e.k * b.maxLoad * maxKg(c, e) / e.base * b.pointsPerRep
      const cost = e.c * (1 - b.boostDiscount)
      bestRate = Math.max(bestRate, perRep / (cost * (b.energyBase + b.maxLoad)))
      lastSet = Math.max(lastSet, b.maxReps * perRep)
    }
  }
  return Math.ceil(b.maxEnergy * bestRate + lastSet + b.showCap)
}

export const scoreLimit = upperBound()
