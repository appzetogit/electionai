import { pickVoter } from '../../shared/pick.ts'
import type { Me } from '../../shared/types.ts'
import { col, type Doc } from './db.ts'

export function toMe(r: Doc): Me {
  return {
    ward: r.ward, part: r.part, booth: r.booth, serial: r.serial, epic: r.epic, nameEn: r.name_en, nameHi: r.name_hi,
    relEn: r.rel_en, relHi: r.rel_hi, relation: r.relation, age: r.age, sex: r.sex, house: r.house, area: r.area,
  }
}

// ponytail: ginti memory me hai, server restart par zero. Ek se zyada server hue to Redis/DB me le jana.
const hits = new Map<string, { n: number; until: number }>()
export function failures(key: string): number {
  const h = hits.get(key)
  return h && h.until > Date.now() ? h.n : 0
}
export function addFailure(key: string, minutes: number) {
  const now = Date.now()
  if (hits.size > 50_000) for (const [k, h] of hits) if (h.until <= now) hits.delete(k)
  const h = hits.get(key)
  if (h && h.until > now) h.n++
  else hits.set(key, { n: 1, until: now + minutes * 60_000 })
}
export const clearFailures = () => hits.clear()

export interface LookupInput {
  name: string
  epic4?: string
  relative?: string
  age?: number
}

/** Ek hi aadmi pakka mile tabhi record. Kya galat tha yeh nahi batate, warna koi andaza laga kar list nikaal lega. */
export async function findVoter(q: LookupInput): Promise<{ key: string; me: Me } | 'need_relative' | null> {
  let rows: Doc[] = []
  if (q.epic4) rows = await col('voters').find({ epic4: q.epic4 }).toArray()
  // Yeh raasta sirf unke liye hai jinka EPIC list me hai hi nahi. App ki login screen se abhi hata hua hai.
  // EPIC wale bhi dhoondhte hain, warna unki jagah milte-julte naam wala koi aur mil jata hai. Neeche unhe mana karte hain.
  else if (q.relative && q.age != null) rows = await col('voters').find({ age: { $gte: q.age - 1, $lte: q.age + 1 } }).toArray()
  const all = rows.map(r => ({ key: r._id as string, epic4: r.epic4, me: toMe(r) }))
  const me = pickVoter(all.map(r => r.me), q)
  if (!me || me === 'need_relative') return me
  const hit = all.find(r => r.me === me)!
  return !q.epic4 && hit.epic4 ? null : { key: hit.key, me }
}
