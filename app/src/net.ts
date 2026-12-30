import { sameName } from '../../shared/normalize.ts'
import type { Me, WardPack } from '../../shared/types.ts'
import { API } from './config.ts'
import { getState, set, type Profile } from './store.ts'

export class NetError extends Error {
  status: number
  code: string
  constructor(status: number, code: string) {
    super(code)
    this.status = status
    this.code = code
  }
}

async function call<T>(method: string, path: string, body?: unknown, token?: string): Promise<T> {
  const stop = new AbortController()
  const timer = setTimeout(() => stop.abort(), 15000)
  try {
    const r = await fetch(API + path, {
      method, signal: stop.signal, body: body ? JSON.stringify(body) : undefined,
      headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}) },
    })
    const data = await r.json()
    if (!r.ok) throw new NetError(r.status, data.code)
    return data as T
  } catch (e) {
    throw e instanceof NetError ? e : new NetError(0, 'offline')
  } finally {
    clearTimeout(timer)
  }
}

export interface LoginInput { name: string; epic4: string; relative?: string }

export async function login(q: LoginInput): Promise<'ok' | 'need_relative'> {
  const r = await call<{ status: 'ok'; token: string; me: Me } | { status: 'need_relative' }>('POST', '/lookup', { ...q, device: getState().device })
  if (r.status === 'need_relative') return r.status
  await pull({ token: r.token, me: r.me, stale: false, expired: false }, true)
  return 'ok'
}

const same = (a: Me, b: Me) => a.ward === b.ward && a.nameEn === b.nameEn && a.epic === b.epic && a.relEn === b.relEn

async function pull(p: Profile, adding = false) {
  const have = getState().packs[p.me.ward]?.version
  const r = await call<{ me: Me | null; version: string; pack: WardPack | null }>('GET', `/sync${have ? `?have=${have}` : ''}`, undefined, p.token)
  const s = getState()
  // Sync ke beech logout ho gaya ho to jawab aane par profile wapas na aaye
  if (!adding && !s.profiles.some(x => x.token === p.token)) return
  const next: Profile = { token: p.token, me: r.me ?? p.me, stale: !r.me, expired: false }
  const i = s.profiles.findIndex(x => same(x.me, p.me))
  // Nayi list me record badla ho to dobara login purane, atke hue profile ki jagah leta hai
  const old = s.profiles.filter(x => !(x.stale && sameName(next.me.nameEn, x.me.nameEn, x.me.nameHi)))
  const profiles = i < 0 ? [...old, next] : s.profiles.map((x, j) => (j === i ? next : x))
  set({
    profiles, syncedAt: Date.now(), active: i < 0 ? profiles.length - 1 : s.active,
    packs: r.pack ? { ...s.packs, [next.me.ward]: { version: r.version, pack: r.pack } } : s.packs,
  })
}

let busy: Promise<boolean> | null = null
/** false = offline. Purana data waise ka waisa rehta hai. */
export function sync(): Promise<boolean> {
  busy ??= run().finally(() => (busy = null))
  return busy
}
async function run(): Promise<boolean> {
  for (const p of getState().profiles) {
    try {
      await pull(p)
    } catch (e) {
      if ((e as NetError).status !== 401) return false
      set({ profiles: getState().profiles.map(x => (x.token === p.token ? { ...x, expired: true } : x)) })
    }
  }
  const { queue, profiles } = getState()
  const token = profiles.find(p => !p.expired)?.token
  if (queue.length && token)
    await call('POST', '/questions', { items: queue }, token).then(() => set({ queue: getState().queue.slice(queue.length) }), () => {})
  return true
}
