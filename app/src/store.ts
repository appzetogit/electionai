import { useSyncExternalStore } from 'react'
import * as Keychain from 'react-native-keychain'
import { createMMKV, type MMKV } from 'react-native-mmkv'
import RNBU from 'react-native-blob-util'
import { maskPii } from '../../shared/answer.ts'
import type { Lang, Me, WardPack } from '../../shared/types.ts'

export interface Profile { token: string; me: Me; stale: boolean; expired: boolean }
export interface Queued { text: string; lang: Lang; intent: string; confidence: number; disliked: boolean }
export interface State {
  device: string
  lang: Lang
  profiles: Profile[]
  active: number
  packs: Record<string, { version: string; pack: WardPack }>
  syncedAt: number
  queue: Queued[]
}

let db: MMKV
let state: State = { device: '', lang: 'hing', profiles: [], active: 0, packs: {}, syncedAt: 0, queue: [] }
const listeners = new Set<() => void>()

/** Android kernel ka surakshit random. JS ka Math.random key banane layak nahi hai. */
async function random(): Promise<string> {
  const r = (await RNBU.fs.readFile('/proc/sys/kernel/random/uuid', 'utf8')) as string
  const hex = r.replace(/[^0-9a-f]/g, '')
  if (hex.length !== 32) throw new Error('Surakshit random nahi mila')
  return hex
}

/** Voter ka data phone par encrypted rehta hai; chaabi Android Keystore me. */
export async function openStore(): Promise<void> {
  // Keystore kabhi-kabhi pehli baar me fail hota hai. Turant nayi chaabi bana di to purana data gaya, aur offline user login bhi nahi kar payega.
  let saved: Awaited<ReturnType<typeof Keychain.getGenericPassword>> = false
  for (let i = 0; i < 5; i++) {
    try {
      saved = await Keychain.getGenericPassword({ service: 'sarthi' })
      break
    } catch {
      await new Promise<void>(r => setTimeout(() => r(), 200 * (i + 1)))
    }
  }
  let key = saved ? saved.password : ''
  if (!key) {
    key = await random()
    await Keychain.setGenericPassword('store', key, { service: 'sarthi' })
  }
  db = createMMKV({ id: 'sarthi', encryptionKey: key, encryptionType: 'AES-256' })
  const text = db.getString('state')
  if (text) state = { ...state, ...JSON.parse(text) }
  if (!state.device) set({ device: await random() })
}

export const getState = () => state
export function set(p: Partial<State>) {
  state = { ...state, ...p }
  db.set('state', JSON.stringify(state))
  listeners.forEach(l => l())
}
/** Is phone se sabhi sadasya hat jate hain. Bhasha, aur bina naam wale ruke hue sawal rehte hain. */
export const logout = () => set({ profiles: [], active: 0, packs: {}, syncedAt: 0 })
export const useStore = () => useSyncExternalStore(l => (listeners.add(l), () => void listeners.delete(l)), getState)

export function enqueue(q: Queued) {
  // Kisi aur vyakti ke naam wale sawal phone se bahar nahi jate
  if (q.intent === 'other_person') return
  set({ queue: [...state.queue, { ...q, text: maskPii(q.text) }].slice(-50) })
}

export function current(s: State) {
  const profile = s.profiles[s.active] ?? s.profiles[0]
  return profile ? { profile, pack: s.packs[profile.me.ward]?.pack } : null
}
