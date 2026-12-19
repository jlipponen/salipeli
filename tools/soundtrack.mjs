// Renders the gym soundtrack offline and encodes it as MP3: `npm run music`.
// Physically modelled (Karplus–Strong) guitars and bass through an oversampled amp and 4×12 cabinet
// model, modal acoustic drums, a plate-style reverb, bus compression and a lookahead limiter.
// Everything is original and deterministic; no samples or third-party recordings are used.
import { mkdirSync, writeFileSync } from 'node:fs'
import { Mp3Encoder } from '@breezystack/lamejs'

const SR = 44100, TAU = Math.PI * 2
const out = new URL('../game/music/', import.meta.url)

// ── Deterministic randomness: the same event always gets the same humanisation, so loops are seamless.
function hash(...n) {
  let h = 2166136261
  for (const v of n) { h ^= Math.floor(v * 1000) | 0; h = Math.imul(h, 16777619) }
  return () => { h = Math.imul(h ^ h >>> 15, 2246822507); h = Math.imul(h ^ h >>> 13, 3266489909); h ^= h >>> 16; return (h >>> 0) / 4294967296 }
}
let seed = 12345
const rand = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296 }
const noise = () => rand() * 2 - 1

// ── RBJ biquads
class Biquad {
  constructor(type, f, q = .707, gain = 0, sr = SR) {
    const w = TAU * f / sr, c = Math.cos(w), s = Math.sin(w), al = s / (2 * q), A = 10 ** (gain / 40), sq = 2 * Math.sqrt(A) * al
    const k = {
      lowpass: [(1 - c) / 2, 1 - c, (1 - c) / 2, 1 + al, -2 * c, 1 - al],
      highpass: [(1 + c) / 2, -(1 + c), (1 + c) / 2, 1 + al, -2 * c, 1 - al],
      bandpass: [al, 0, -al, 1 + al, -2 * c, 1 - al],
      peaking: [1 + al * A, -2 * c, 1 - al * A, 1 + al / A, -2 * c, 1 - al / A],
      lowshelf: [A * ((A + 1) - (A - 1) * c + sq), 2 * A * ((A - 1) - (A + 1) * c), A * ((A + 1) - (A - 1) * c - sq), (A + 1) + (A - 1) * c + sq, -2 * ((A - 1) + (A + 1) * c), (A + 1) + (A - 1) * c - sq],
      highshelf: [A * ((A + 1) + (A - 1) * c + sq), -2 * A * ((A - 1) + (A + 1) * c), A * ((A + 1) + (A - 1) * c - sq), (A + 1) - (A - 1) * c + sq, 2 * ((A - 1) - (A + 1) * c), (A + 1) - (A - 1) * c - sq]
    }[type]
    ;[this.b0, this.b1, this.b2] = k.slice(0, 3).map(v => v / k[3]);[this.a1, this.a2] = k.slice(4).map(v => v / k[3])
    this.z1 = this.z2 = 0
  }
  run(x) { const y = this.b0 * x + this.z1; this.z1 = this.b1 * x - this.a1 * y + this.z2; this.z2 = this.b2 * x - this.a2 * y; return y }
}
const chainRun = (filters, x) => { for (const f of filters) x = f.run(x); return x }
const filtered = (data, ...filters) => { for (let i = 0; i < data.length; i++) data[i] = chainRun(filters, data[i]); return data }

// ── Karplus–Strong string with pick position, brightness, damping and pitch modulation.
function pluck(target, start, hz, { life, t60 = 3, bright = .7, pos = .18, vel = 1, mute = false, damp = .04, pitch }) {
  const mask = 8191, buf = new Float32Array(mask + 1)
  const s = mute ? .5 : .5 - .42 * bright
  const period = SR / hz
  // Excitation: a low-passed noise burst, comb-filtered by the pick position.
  const exc = new Float32Array(Math.round(period)), lp = mute ? .25 : .25 + .7 * bright
  let z = 0
  for (let i = 0; i < exc.length; i++) { z += lp * (noise() - z); exc[i] = z }
  const notch = Math.max(1, Math.round(pos * period))
  for (let i = exc.length - 1; i >= notch; i--) exc[i] -= exc[i - notch]
  let prev = 0, w = 0, dc = 0, dcOut = 0
  const end = Math.min(target.length, start + Math.ceil((life + damp * 8) * SR))
  for (let n = 0, i = start; i < end; n++, i++) {
    const t = n / SR, f = pitch ? hz * pitch(t) : hz, len = SR / f
    const g = 10 ** (-3 / (f * (t < life ? (mute ? .16 : t60) : damp)))
    const r = w - (len - s), i0 = Math.floor(r), fr = r - i0
    const cur = buf[i0 & mask] * (1 - fr) + buf[(i0 + 1) & mask] * fr
    const y = g * ((1 - s) * cur + s * prev) + (n < exc.length ? exc[n] * vel : 0)
    prev = cur; buf[w & mask] = y; w++
    // DC blocker on the output only.
    dcOut = y - dc + .995 * dcOut; dc = y
    target[i] += dcOut
  }
}

// ── Amp: tube-screamer style boost, two oversampled asymmetric gain stages, tone stack and 4×12 cabinet.
function amp(di, { drive = 1, scoop = -4, presence = 3, mids = 0 } = {}) {
  const pre = [new Biquad('highpass', 130, .7), new Biquad('peaking', 850, .8, 7 + mids)]
  const os = SR * 4, aa = () => [new Biquad('lowpass', 15000, .54, 0, os), new Biquad('lowpass', 15000, 1.31, 0, os)]
  const stage = (gain, bias) => { const a = aa(); let last = 0; const off = Math.tanh(bias); return x => { let y = 0; for (let k = 1; k <= 4; k++) { const v = last + (x - last) * k / 4; y = chainRun(a, Math.tanh(gain * v + bias) - off) } last = x; return y } }
  const s1 = stage(14 * drive, .3), s2 = stage(5, -.2)
  const inter = [new Biquad('highpass', 45, .7), new Biquad('lowpass', 7500, .7)]
  const tone = [new Biquad('lowshelf', 110, .7, 1.5), new Biquad('peaking', 480, .9, scoop), new Biquad('peaking', 3000, 1, presence)]
  const cab = [new Biquad('highpass', 72, .9), new Biquad('peaking', 115, 1.4, 4.5), new Biquad('peaking', 1900, 1.2, 2.5), new Biquad('peaking', 3600, 2, 3),
    new Biquad('peaking', 5600, 1, -6), new Biquad('lowpass', 6000, .6), new Biquad('lowpass', 6400, .6)]
  const outBuf = new Float32Array(di.length)
  for (let i = 0; i < di.length; i++) outBuf[i] = chainRun(cab, chainRun(tone, s2(chainRun(inter, s1(chainRun(pre, di[i]))))))
  return outBuf
}

// ── Freeverb
function reverb(inL, inR, { room = .8, damp = .35, width = 1 } = {}) {
  const comb = [1116, 1188, 1277, 1356, 1422, 1491, 1557, 1617], all = [556, 441, 341, 225]
  const make = spread => ({
    combs: comb.map(n => ({ b: new Float32Array(n + spread), i: 0, s: 0 })),
    alls: all.map(n => ({ b: new Float32Array(n + spread), i: 0 }))
  })
  const ch = [make(0), make(23)], outL = new Float32Array(inL.length), outR = new Float32Array(inL.length)
  for (let n = 0; n < inL.length; n++) {
    const x = (inL[n] + inR[n]) * .015, res = []
    for (const c of ch) {
      let y = 0
      for (const k of c.combs) { const o = k.b[k.i]; k.s = o * (1 - damp) + k.s * damp; k.b[k.i] = x + k.s * room; k.i = (k.i + 1) % k.b.length; y += o }
      for (const a of c.alls) { const o = a.b[a.i]; a.b[a.i] = y + o * .5; a.i = (a.i + 1) % a.b.length; y = o - y }
      res.push(y)
    }
    const w1 = width / 2 + .5, w2 = (1 - width) / 2
    outL[n] = res[0] * w1 + res[1] * w2; outR[n] = res[1] * w1 + res[0] * w2
  }
  return [outL, outR]
}

// ── Drums: modal and filtered-noise models, a few variations each.
function sample(seconds, fn) { const d = new Float32Array(Math.ceil(seconds * SR)); for (let i = 0; i < d.length; i++) d[i] = fn(i / SR, i); return d }
function kick() {
  const hp = new Biquad('highpass', 3500, .7), eq = [new Biquad('peaking', 380, 1, -6), new Biquad('peaking', 4200, 1, 5), new Biquad('highpass', 30, .7)]
  let ph = 0
  return filtered(sample(.5, t => {
    ph += TAU * (47 + 120 * Math.exp(-t * 30) + 380 * Math.exp(-t * 400)) / SR
    const body = Math.sin(ph) * Math.exp(-t * 7), click = hp.run(noise()) * Math.exp(-t * 450) * .9
    return Math.tanh(1.6 * (body + click))
  }), ...eq)
}
function snare() {
  const wires = [new Biquad('highpass', 1800, .7), new Biquad('peaking', 5500, .8, 6)], crack = new Biquad('highpass', 3000, .7)
  return filtered(sample(.7, t => {
    const drop = 1 + .06 * Math.exp(-t * 50)
    const shell = Math.sin(TAU * 186 * drop * t) * Math.exp(-t * 20) * .8 + Math.sin(TAU * 327 * drop * t) * Math.exp(-t * 28) * .45 + Math.sin(TAU * 441 * t) * Math.exp(-t * 34) * .25
    const w = chainRun(wires, noise()) * Math.exp(-t * 10) * Math.min(1, t * 900) * .55
    return Math.tanh(1.4 * (shell + w + crack.run(noise()) * Math.exp(-t * 220) * .6))
  }), new Biquad('highpass', 90, .7))
}
function tom(hz) {
  return sample(.8, t => Math.tanh(1.3 * (Math.sin(TAU * hz * (1 + .25 * Math.exp(-t * 30)) * t) * Math.exp(-t * 6) + noise() * Math.exp(-t * 60) * .2)))
}
function metal(seconds, count, lo, hi, decay, wash, hp) {
  const parts = Array.from({ length: count }, () => { const f = lo * (hi / lo) ** rand(); return [f, rand() * TAU, (f / 1000) ** -.35 * (.4 + rand()), decay * (.5 + rand()) * (1 + f / 8000)] })
  const h1 = new Biquad('highpass', hp, .7), h2 = new Biquad('highpass', hp, .7)
  const d = sample(seconds, t => {
    let s = 0
    for (const [f, p, a, k] of parts) s += a * Math.sin(TAU * f * t + p) * Math.exp(-t * k)
    return s / Math.sqrt(count) + h2.run(h1.run(noise())) * (wash * Math.exp(-t * decay * 1.3) + 1.2 * Math.exp(-t * 60))
  })
  let peak = 0; for (const v of d) peak = Math.max(peak, Math.abs(v))
  return d.map(v => v / peak)
}
function clank() {
  return sample(1, t => ([[392, 1, 7], [1021, .8, 11], [1693, .6, 15], [2577, .45, 21], [3911, .32, 29], [5320, .2, 38]])
    .reduce((s, [f, a, k]) => s + a * Math.sin(TAU * f * t + f) * Math.exp(-t * k), 0) * .4 + noise() * .7 * Math.exp(-t * 120))
}
const variants = (n, make) => Array.from({ length: n }, make)
const kit = {
  kick: variants(4, kick), snare: variants(4, snare), tomHi: [tom(150)], tomLo: [tom(98)],
  hat: variants(4, () => metal(.12, 40, 3000, 16000, 45, .5, 6000)),
  open: variants(2, () => metal(.8, 50, 2500, 15000, 6, .5, 5000)),
  crashL: variants(2, () => metal(2.6, 140, 380, 15000, 1.4, .35, 3000)),
  crashR: variants(2, () => metal(2.6, 140, 400, 15500, 1.4, .35, 3000)),
  china: variants(2, () => metal(1.6, 110, 600, 12000, 2.6, .7, 2000)),
  clank: [clank()]
}

// ── Score. Sixteenths: hex fret = power chord on the low D string, x = palm mute, - = hold, . = rest.
const riffs = {
  A: ['xx.xxx.x3--.1--.', 'xx.xxx.x5--.6-7-', 'xx.xxx.x3--.1--.', 'xx.xxx.x8-7-6-1-'],
  A2: ['0--.xx.x0--.xx.x', '1--.xx.x1--.6-5-', '0--.xx.x0--.xx.x', '3--.1--.0-----xx'],
  B: ['0-----x.x.3-----', '8-----x.x.7-----', '5-----x.x.3-----', 'a-----x.x.0-----'],
  C: ['0..0..0...xx.x..', '1..1..1...xx.6..', '0..0..0...xx.x..', '3..3..1.....x.x.'],
  C2: ['0.....0.....0...', '1.....1.....6---', '0.....0.....0...', '3...3...1...xxxx'],
  D: ['x.x.x.x.xxxxxxxx', 'xxxxxxxx3-3-5-5-', 'xxxxxxxxxxxxxxxx', '6-6-7-7-8-8-a...']
}
// Lead guitar, semitones above D4 (hex).
const leads = {
  B: ['0-------3---5---', '6-------5---3---', '3-------5---7---', 'a-------c-------'],
  B2: ['7---a---c-------', 'f---d---c---a---', 'c---a---8---7---', 'a---c---f-------'],
  D: ['', 'c-c-f-f-........', '', '']
}
const songs = {
  normal: { bpm: 140, parts: [['A', 'A'], ['A2', 'A2'], ['B', 'B'], ['C', 'C'], ['A', 'A3'], ['B', 'B2'], ['C2', 'C2'], ['D', 'D']] },
  boost: { bpm: 166, parts: [['A', 'A3'], ['B', 'B2'], ['C', 'C'], ['D', 'D']] }
}

function render(name, { bpm, parts }) {
  const tick = 15 / bpm, bars = parts.length * 4, loop = bars * 16 * tick
  const total = Math.ceil((loop * 2 + 3) * SR)
  const di = [new Float32Array(total), new Float32Array(total)], bassDi = new Float32Array(total), leadDi = new Float32Array(total)
  const drumL = new Float32Array(total), drumR = new Float32Array(total), roomL = new Float32Array(total), roomR = new Float32Array(total)
  const fx = new Float32Array(total)
  const hit = (list, t, gain, pan = 0, room = .2, salt = 0) => {
    const r = hash(t * 1000, salt), s = list[Math.floor(r() * list.length)], at = Math.round((t + (r() - .5) * .004) * SR)
    const v = gain * (.9 + .2 * r()), l = v * Math.min(1, 1 - pan), rr = v * Math.min(1, 1 + pan)
    for (let i = 0; i < s.length && at + i < total; i++) { const x = s[i]; drumL[at + i] += x * l; drumR[at + i] += x * rr; roomL[at + i] += x * l * room; roomR[at + i] += x * rr * room }
  }
  for (let pass = 0; pass < 2; pass++) for (let bar = 0; bar < bars; bar++) {
    const [riffName, feel] = parts[bar >> 2], k = bar % 4, riff = riffs[riffName][k], lead = (leads[feel] ?? leads[riffName] ?? [])[k] ?? ''
    for (let i = 0; i < 16; i++) {
      const t = (pass * bars * 16 + bar * 16 + i) * tick, c = riff[i], strike = c !== '.' && c !== '-', muted = c === 'x'
      if (strike) {
        let n = 1; while (riff[i + n] === '-') n++
        const fret = muted ? 0 : parseInt(c, 16), life = muted ? tick * .9 : tick * n - .015, accent = i % 4 === 0 ? 1 : .85
        // Two takes, each strummed down from the root a few milliseconds apart.
        for (const [side, buf] of di.entries()) {
          const r = hash(bar, i, side, 7)
          const at = t + (r() - .5) * .008
          ;(muted ? [0, 7] : [0, 7, 12]).forEach((iv, s) => {
            const hz = 73.416 * 2 ** ((fret + iv) / 12) * 2 ** ((r() - .5) * .004)
            pluck(buf, Math.round((at + s * .0035) * SR), hz, { life: life - s * .0035, bright: .55 + .25 * r(), pos: .12 + .1 * r(), vel: accent * (.85 + .2 * r()), mute: muted })
          })
        }
        pluck(bassDi, Math.round(t * SR), 36.708 * 2 ** (fret / 12), { life, t60: 4, bright: .45, pos: .2, vel: accent, mute: muted })
      }
      const ln = lead[i]
      if (ln && ln !== '.' && ln !== '-') {
        let n = 1; while (lead[i + n] === '-') n++
        const hz = 293.66 * 2 ** (parseInt(ln, 16) / 12), len = tick * n
        // Picked a semitone flat and bent up; vibrato grows on held notes.
        pluck(leadDi, Math.round(t * SR), hz, { life: len - .01, t60: 8, bright: .8, pos: .13, vel: 1,
          pitch: x => 2 ** ((-1 + Math.min(1, x / .07)) / 12) * (1 + .011 * Math.min(1, Math.max(0, x - .18) / .3) * Math.sin(TAU * 5.6 * x)) })
      }
      // Drums
      const part = riffName, beat = i % 4 === 0
      const back = part.startsWith('C') ? i === 8 : i === 4 || i === 12
      const fill = (part === 'B' && k === 3 && i >= 12) || (part === 'A2' && k === 3 && i >= 13)
      let kickOn = false
      if (part === 'A' || part === 'A2') kickOn = feel === 'A3' ? true : strike && !back
      if (part === 'B') kickOn = !back || feel === 'B2'
      if (part.startsWith('C')) kickOn = strike && !back
      if (part === 'D') kickOn = k < 2 ? i % 2 === 0 : k === 2 || (i < 12 && i % 2 === 0)
      if (fill) { hit(i % 2 ? kit.tomLo : kit.tomHi, t, .8, i % 2 ? .35 : -.25, .3, 3) }
      if (kickOn) hit(kit.kick, t, beat ? .95 : .85, 0, .05, 1)
      if (back && !fill) hit(kit.snare, t, 1, .05, .55, 2)
      if (part === 'D' && k === 2 && i % 2 === 0 && !back) hit(kit.snare, t, .7, .05, .5, 2)
      if (part === 'D' && k === 3 && i < 12) hit(kit.snare, t, .25 + i * .06, .05, .5, 2)
      const crash = i === 0 && (k === 0 || part === 'B' || part === 'C2' || feel === 'A3')
      if (crash) hit(bar % 2 ? kit.crashR : kit.crashL, t, .55, bar % 2 ? .55 : -.55, .35, 4)
      else if (part.startsWith('C') && strike && !muted) hit(kit.china, t, .4, -.4, .3, 5)
      else if (part === 'A' || part === 'A2') { if (feel === 'A3' ? beat : i % 2 === 0) hit(feel === 'A3' ? kit.crashR : i === 14 ? kit.open : kit.hat, t, feel === 'A3' ? .3 : beat ? .4 : .28, .35, .1, 6) }
      else if (part === 'B' && i % 2 === 0) hit(kit.hat, t, beat ? .42 : .3, .35, .1, 6)
      else if (part.startsWith('C') && beat) hit(kit.open, t, .3, .35, .15, 6)
      else if (part === 'D' && k < 3) hit(kit.hat, t, i % 2 ? .22 : .36, .35, .1, 6)
      if ((part === 'A' && i === 14 && k % 2) || (part.startsWith('C') && muted)) hit(kit.clank, t, .35, -.3, .4, 7)
      // Production: sub drops into the heavy sections and a rising sweep before the loop.
      if (i === 0 && (bar === 0 || (k === 0 && part.startsWith('C')))) {
        const at = Math.round(t * SR); let ph = 0
        for (let n = 0; n < 1.4 * SR && at + n < total; n++) { const x = n / SR; ph += TAU * (30 + 80 * Math.exp(-x * 2.5)) / SR; fx[at + n] += Math.sin(ph) * Math.exp(-x * 3) * .9 }
      }
      if (part === 'D' && k === 3 && i === 0) {
        const at = Math.round(t * SR), len = Math.round(tick * 12 * SR)
        let lp = 0, bp = 0
        for (let n = 0; n < len; n++) { const x = n / len, c = 2 * Math.sin(Math.PI * Math.min(.45, 300 * 25 ** x / SR)); const v = noise(); lp += c * bp; bp += c * (v - lp - .35 * bp); fx[at + n] += bp * x * x * .35 }
      }
    }
  }

  // ── Mix
  const rms = (d, from = 0, to = d.length) => { let s = 0, c = 0; for (let i = from; i < to; i++) { if (Math.abs(d[i]) > 1e-4) { s += d[i] * d[i]; c++ } } return Math.sqrt(s / Math.max(1, c)) }
  const norm = (d, db) => { const g = 10 ** (db / 20) / (rms(d) || 1); for (let i = 0; i < d.length; i++) d[i] *= g; return d }
  const gtrL = norm(amp(norm(di[0], -12)), -20.5), gtrR = norm(amp(norm(di[1], -12), { scoop: -3, presence: 2.5 }), -20.5)
  const bassClean = filtered(Float32Array.from(bassDi), new Biquad('lowpass', 2200, .7), new Biquad('lowshelf', 90, .7, 3))
  const bassGrit = amp(Float32Array.from(bassDi), { drive: .3, scoop: 0 })
  filtered(bassGrit, new Biquad('highpass', 350, .7))
  norm(bassClean, -22); norm(bassGrit, -30)
  const lead = norm(amp(norm(leadDi, -12), { drive: 1.4, scoop: 0, mids: 3, presence: 1 }), -21)
  // Dotted-eighth delay on the lead.
  const delay = new Float32Array(total), dt = Math.round(tick * 3 * SR), dlp = new Biquad('lowpass', 2800, .7)
  for (let i = dt; i < total; i++) delay[i] = dlp.run(lead[i - dt] + delay[i - dt] * .32) * .9
  const drumGain = 10 ** (-18.5 / 20) / rms(drumL.map((v, i) => (v + drumR[i]) / 2))
  // Room: drums, lead and a little guitar.
  const sendL = new Float32Array(total), sendR = new Float32Array(total)
  for (let i = 0; i < total; i++) {
    sendL[i] = roomL[i] * drumGain + lead[i] * .35 + delay[i] * .3 + gtrL[i] * .06
    sendR[i] = roomR[i] * drumGain + lead[i] * .35 + delay[i] * .3 + gtrR[i] * .06
  }
  const [revL, revR] = reverb(sendL, sendR, { room: .82, damp: .4 })
  const fxN = norm(fx, -24)
  let L = new Float32Array(total), R = new Float32Array(total)
  for (let i = 0; i < total; i++) {
    const b = bassClean[i] + bassGrit[i], c = b + lead[i] * .9 + fxN[i]
    L[i] = gtrL[i] * .95 + gtrR[i] * .12 + c + delay[i] * .35 + drumL[i] * drumGain + revL[i] * 2.4
    R[i] = gtrR[i] * .95 + gtrL[i] * .12 + c + delay[i] * .45 + drumR[i] * drumGain + revR[i] * 2.4
  }

  // ── Master: glue compressor, makeup to the target loudness, lookahead limiter at −1 dBFS.
  {
    let env = 0
    const att = Math.exp(-1 / (.01 * SR)), rel = Math.exp(-1 / (.15 * SR)), thr = -16, ratio = 3
    const hp = [new Biquad('highpass', 25, .7), new Biquad('highpass', 25, .7)]
    for (let i = 0; i < total; i++) {
      L[i] = hp[0].run(L[i]); R[i] = hp[1].run(R[i])
      const x = Math.max(Math.abs(L[i]), Math.abs(R[i])) + 1e-9
      env = x > env ? att * env + (1 - att) * x : rel * env + (1 - rel) * x
      const over = 20 * Math.log10(env) - thr, g = over > 0 ? 10 ** (-over * (1 - 1 / ratio) / 20) : 1
      L[i] *= g; R[i] *= g
    }
  }
  const start = Math.round(loop * SR), end = start + Math.round(loop * SR)
  const level = rms(L, start, end) + rms(R, start, end)
  const make = 2 * 10 ** (-14.5 / 20) / level
  const ceil = 10 ** (-1 / 20), look = Math.round(.004 * SR), relG = 1 - Math.exp(-1 / (.06 * SR))
  const want = new Float32Array(total)
  for (let i = 0; i < total; i++) want[i] = Math.min(1, ceil / (Math.max(Math.abs(L[i]), Math.abs(R[i])) * make + 1e-9))
  const gain = new Float32Array(total)
  // Sliding minimum over the lookahead window, then instant attack and smooth release.
  let g = 1
  for (let i = 0; i < total; i++) {
    let m = 1; for (let j = i; j < Math.min(total, i + look); j++) if (want[j] < m) m = want[j]
    g = m < g ? m : g + (m - g) * relG; gain[i] = g
  }
  const outL = new Float32Array(end - start), outR = new Float32Array(end - start)
  for (let i = start; i < end; i++) { outL[i - start] = L[i] * make * gain[i]; outR[i - start] = R[i] * make * gain[i] }

  // Onset of the loop's first downbeat, so the player can compensate for the MP3 decoder delay.
  let peak = 0; for (let i = 0; i < .3 * SR; i++) peak = Math.max(peak, Math.abs(outL[i]))
  let onset = 0; while (Math.abs(outL[onset]) < .25 * peak) onset++

  const enc = new Mp3Encoder(2, SR, 160), chunks = []
  const toInt = d => Int16Array.from(d, v => Math.max(-32768, Math.min(32767, Math.round(v * 32767))))
  const li = toInt(outL), ri = toInt(outR)
  for (let i = 0; i < li.length; i += 1152) chunks.push(enc.encodeBuffer(li.subarray(i, i + 1152), ri.subarray(i, i + 1152)))
  chunks.push(enc.flush())
  writeFileSync(new URL(`${name}.mp3`, out), Buffer.concat(chunks.map(c => Buffer.from(c.buffer, c.byteOffset, c.byteLength))))
  if (preview) writeFileSync(`${preview}/${name}.wav`, wav(outL, outR))
  let p = 0; for (let i = 0; i < outL.length; i++) p = Math.max(p, Math.abs(outL[i]), Math.abs(outR[i]))
  console.log(name, { seconds: +loop.toFixed(3), peak: +p.toFixed(3), rmsDb: +(20 * Math.log10((rms(outL) + rms(outR)) / 2)).toFixed(1) })
  return { seconds: loop, onset: onset / SR }
}

// `npm run music -- <folder>` also writes lossless WAV previews there.
const preview = process.argv[2]
function wav(l, r) {
  const b = Buffer.alloc(44 + l.length * 4)
  b.write('RIFF', 0); b.writeUInt32LE(36 + l.length * 4, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(2, 22)
  b.writeUInt32LE(SR, 24); b.writeUInt32LE(SR * 4, 28); b.writeUInt16LE(4, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(l.length * 4, 40)
  for (let i = 0; i < l.length; i++) { b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, l[i])) * 32767), 44 + i * 4); b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, r[i])) * 32767), 46 + i * 4) }
  return b
}
mkdirSync(out, { recursive: true })
const meta = {}
for (const [name, song] of Object.entries(songs)) meta[name] = render(name, song)
writeFileSync(new URL('soundtrack.json', out), JSON.stringify(meta, null, 1) + '\n')
