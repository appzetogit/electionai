import { NativeModules } from 'react-native'
import { nameKeys } from '../../shared/normalize.ts'
import { pickVoter, unpackMe } from '../../shared/pick.ts'
import type { Me, WardPack } from '../../shared/types.ts'

const native = NativeModules.Vault as { unlock(secrets: string[]): Promise<string[]>; ward(no: number): Promise<string> }

export interface Unlocked { me: Me; version: string; pack: WardPack; built: number }

/** Bina internet login. null = mila nahi. Reject = is phone/APK me offline list hai hi nahi. */
export async function unlock(q: { name: string; epic4: string; relative?: string }): Promise<Unlocked | 'need_relative' | null> {
  const found = await native.unlock(nameKeys(q.name).map(k => `${q.epic4}|${k}`))
  // Ek hi record naam ke do shabdon se khul sakta hai
  const rows = [...new Set(found.flatMap(j => (JSON.parse(j) as unknown[][]).map(r => JSON.stringify(r))))].map(r => unpackMe(JSON.parse(r)))
  const me = pickVoter(rows, q)
  if (!me || me === 'need_relative') return me
  return { me, ...(JSON.parse(await native.ward(me.ward)) as Omit<Unlocked, 'me'>) }
}
