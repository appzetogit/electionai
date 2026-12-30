import { fold, sameName } from './normalize.ts'
import type { Me } from './types.ts'

export interface LoginQuery { name: string; relative?: string; age?: number }

/** Server aur phone ka offline login dono isi se chunte hain. Ek hi aadmi pakka mile tabhi record, andaza kabhi nahi. */
export function pickVoter(rows: Me[], q: LoginQuery): Me | 'need_relative' | null {
  rows = rows.filter(r => sameName(q.name, r.nameEn, r.nameHi))
  if (q.relative) rows = rows.filter(r => sameName(q.relative!, r.relEn, r.relHi))
  // Kai mile to jo jaankari hu-ba-hu mile usse chhaanto. Phir bhi ek na bache to andaza nahi lagana.
  for (const same of [
    (r: Me) => [r.nameEn, r.nameHi].some(n => fold(n) === fold(q.name)),
    (r: Me) => q.age == null || r.age === q.age,
    (r: Me) => !q.relative || [r.relEn, r.relHi].some(n => fold(n) === fold(q.relative!)),
  ])
    if (rows.length > 1 && rows.some(same)) rows = rows.filter(same)
  if (rows.length > 1) return q.relative ? null : 'need_relative'
  return rows[0] ?? null
}

export const epic4 = (epic: string | null) => epic?.replace(/\D/g, '').slice(-4) || null

// APK ki file chhoti rahe isliye record bina field ke naam ke jata hai
const FIELDS = ['ward', 'part', 'booth', 'serial', 'epic', 'nameEn', 'nameHi', 'relEn', 'relHi', 'relation', 'age', 'sex', 'house', 'area'] as const satisfies (keyof Me)[]
export const packMe = (m: Me) => FIELDS.map(f => m[f])
export const unpackMe = (a: unknown[]) => Object.fromEntries(FIELDS.map((f, i) => [f, a[i]])) as unknown as Me
