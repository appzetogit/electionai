import { fold } from './normalize.ts'
import type { Model } from './types.ts'

export interface Example {
  text: string
  label: string
}

const DIM = 8192

function hash(s: string): number {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619)
  return (h >>> 0) % DIM
}

/**
 * Shabd, shabd-jodi aur 3-4 akshar ke tukde. Tukde hi galat spelling ko sambhalte hain.
 * Yeh ya fold() badla to naya APK bhi dena hoga, warna purani app naye model ko galat padhegi.
 */
export function features(text: string): Map<number, number> {
  const words = fold(text).replace(/(?<!form )\d+/g, '0').split(' ').filter(Boolean)
  const f = new Map<number, number>()
  const add = (k: string, v: number) => {
    const i = hash(k)
    f.set(i, (f.get(i) ?? 0) + v)
  }
  words.forEach((w, i) => {
    add('w' + w, 1)
    if (i) add('b' + words[i - 1] + ' ' + w, 0.7)
    const p = `<${w}>`
    for (const n of [3, 4]) for (let j = 0; j + n <= p.length; j++) add('c' + p.slice(j, j + n), 0.4)
  })
  const norm = Math.sqrt([...f.values()].reduce((s, v) => s + v * v, 0)) || 1
  for (const [k, v] of f) f.set(k, v / norm)
  return f
}

function softmax(z: number[]): number[] {
  const m = Math.max(...z)
  const e = z.map(v => Math.exp(v - m))
  const s = e.reduce((a, b) => a + b, 0)
  return e.map(v => v / s)
}

function rng(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const SWAPS = [
  ['hai', 'h', 'he', 'hain'], ['kaha', 'kahan', 'kha', 'kidhar'], ['kya', 'kia', 'ky'], ['kitne', 'kitney', 'ktne'],
  ['mera', 'mra', 'meraa'], ['nahi', 'nhi', 'nai'], ['batao', 'btao', 'bataye', 'bataiye'], ['mein', 'me', 'mai'],
  ['kaun', 'kon', 'koun'], ['kaise', 'kese', 'kaisay'], ['booth', 'both', 'boot', 'buth'], ['number', 'no', 'num', 'nambar'],
  ['chahiye', 'chaiye', 'chahie'], ['voter', 'votar', 'voters'],
]

/** Asli users jaisi spelling ki galtiyan bana kar training data badhao. */
function noisy(text: string, rand: () => number): string {
  const words = translitKeep(text).split(' ').map(w => {
    const group = SWAPS.find(g => g.includes(w))
    if (group && rand() < 0.5) return group[Math.floor(rand() * group.length)]!
    if (w.length > 4 && rand() < 0.15) {
      const i = 1 + Math.floor(rand() * (w.length - 2))
      return w.slice(0, i) + w.slice(i + 1)
    }
    return w
  })
  return words.join(' ')
}
const translitKeep = (s: string) => (/[\u0900-\u097f]/.test(s) ? fold(s) : s.toLowerCase())

export function train(examples: Example[], version: number, epochs = 30): Model {
  const labels = [...new Set(examples.map(e => e.label))].sort()
  const rand = rng(7)
  const perLabel = labels.map(l => examples.filter(e => e.label === l).length)
  const biggest = Math.max(...perLabel)
  const data: { k: Int32Array; v: Float64Array; y: number; w: number }[] = []
  const push = (text: string, y: number, w: number) => {
    const f = features(text)
    data.push({ k: Int32Array.from(f.keys()), v: Float64Array.from(f.values()), y, w })
  }
  for (const e of examples) {
    const y = labels.indexOf(e.label)
    // Kam udaharan wale label (naye FAQ) ko zyada noisy copies, taaki bade label unhe daba na dein.
    const copies = Math.min(12, Math.round((3 * biggest) / perLabel[y]!))
    const w = biggest / (perLabel[y]! * (1 + copies))
    push(e.text, y, w)
    for (let c = 0; c < copies; c++) push(noisy(e.text, rand), y, w)
  }
  const meanW = data.reduce((s, d) => s + d.w, 0) / data.length

  const L = labels.length
  const W = labels.map(() => new Float64Array(DIM))
  const G = labels.map(() => new Float64Array(DIM).fill(1e-6)) // Adagrad
  const b = new Array<number>(L).fill(0)
  const z = new Array<number>(L).fill(0)
  for (let ep = 0; ep < epochs; ep++) {
    for (let i = data.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1))
      ;[data[i], data[j]] = [data[j]!, data[i]!]
    }
    for (const { k, v, y, w } of data) {
      for (let l = 0; l < L; l++) {
        const wl = W[l]!
        let s = b[l]!
        for (let i = 0; i < k.length; i++) s += wl[k[i]!]! * v[i]!
        z[l] = s
      }
      const p = softmax(z)
      for (let l = 0; l < L; l++) {
        const err = (p[l]! - (l === y ? 1 : 0)) * (w / meanW)
        if (Math.abs(err) < 1e-4) continue
        b[l]! -= 0.02 * err
        const wl = W[l]!
        const gl = G[l]!
        for (let i = 0; i < k.length; i++) {
          const j = k[i]!
          const g = err * v[i]! + 1e-5 * wl[j]!
          gl[j]! += g * g
          wl[j]! -= (0.3 * g) / Math.sqrt(gl[j]!)
        }
      }
    }
  }

  // int8 me chhota karo: phone par chhota download
  const bytes = new Uint8Array(L * DIM)
  const scale = W.map((wl, l) => {
    let m = 1e-9
    for (const v of wl) m = Math.max(m, Math.abs(v))
    for (let k = 0; k < DIM; k++) bytes[l * DIM + k] = Math.round((wl[k]! / m) * 127) & 255
    return m / 127
  })
  let bin = ''
  for (let i = 0; i < bytes.length; i += 8192) bin += String.fromCharCode(...bytes.subarray(i, i + 8192))
  return { version, labels, dim: DIM, scale, weights: btoa(bin), bias: b }
}

let cache: { key: string; w: Int8Array } | null = null
function weightsOf(m: Model): Int8Array {
  if (cache?.key === m.weights) return cache.w
  const bin = atob(m.weights)
  const w = new Int8Array(bin.length)
  for (let i = 0; i < bin.length; i++) w[i] = (bin.charCodeAt(i) << 24) >> 24
  cache = { key: m.weights, w }
  return w
}

export function predict(m: Model, text: string): { label: string; confidence: number; top: string[] } {
  const w = weightsOf(m)
  const x = [...features(text)]
  if (!x.length) return { label: 'out_of_scope', confidence: 0, top: [] }
  const p = softmax(m.labels.map((_, l) => x.reduce((s, [k, v]) => s + w[l * m.dim + k]! * m.scale[l]! * v, m.bias[l]!)))
  const order = p.map((_, i) => i).sort((a, b) => p[b]! - p[a]!)
  return { label: m.labels[order[0]!]!, confidence: p[order[0]!]!, top: order.slice(0, 6).map(i => m.labels[i]!) }
}

export function accuracy(m: Model, test: Example[]): { accuracy: number; wrong: (Example & { got: string })[] } {
  const wrong = test.map(e => ({ ...e, got: predict(m, e.text).label })).filter(e => e.got !== e.label)
  return { accuracy: test.length ? 1 - wrong.length / test.length : 0, wrong }
}
