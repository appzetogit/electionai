import { sameName } from '../../shared/normalize.ts'
import { epic4 } from '../../shared/pick.ts'
import type { Me, WardPack } from '../../shared/types.ts'
import { API } from './config.ts'
import { getState, set, type Profile } from './store.ts'
import { unlock } from './vault.ts'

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

type Lookup = { status: 'ok'; token: string; me: Me } | { status: 'need_relative' }
const lookup = (q: LoginInput) => call<Lookup>('POST', '/lookup', { ...q, device: getState().device })

export async function login(q: LoginInput): Promise<'ok' | 'need_relative'> {
  let r: Lookup
  try {
    r = await lookup(q)
  } catch (e) {
    if ((e as NetError).code !== 'offline') throw e
    return loginOffline(q, e as NetError)
  }
  if (r.status === 'need_relative') return r.status
  await pull({ token: r.token, me: r.me, stale: false, expired: false }, true)
  return 'ok'
}

/** Internet nahi: APK ke andar ki band list se. Token khaali rehta hai, internet aane par run() server se le aata hai. */
async function loginOffline(q: LoginInput, offline: NetError): Promise<'ok' | 'need_relative'> {
  const u = await unlock(q).catch(() => { throw offline })
  if (u === 'need_relative') return u
  if (!u) throw new NetError(404, 'not_found')
  // Phone me pehle se server ka package ho to woh APK wale se naya hai
  save({ token: '', me: u.me, stale: false, expired: false }, u.me, getState().packs[u.me.ward] ?? { version: u.version, pack: u.pack }, u.built)
  return 'ok'
}

const same = (a: Me, b: Me) => a.ward === b.ward && a.nameEn === b.nameEn && a.epic === b.epic && a.relEn === b.relEn

async function pull(p: Profile, adding = false) {
  const have = getState().packs[p.me.ward]?.version
  const r = await call<{ me: Me | null; version: string; pack: WardPack | null }>('GET', `/sync${have ? `?have=${have}` : ''}`, undefined, p.token)
  const s = getState()
  // Sync ke beech logout ho gaya ho to jawab aane par profile wapas na aaye
  if (!adding && !s.profiles.some(x => x.token === p.token)) return
  save({ token: p.token, me: r.me ?? p.me, stale: !r.me, expired: false }, p.me, r.pack ? { version: r.version, pack: r.pack } : undefined, Date.now())
}

function save(next: Profile, was: Me, pack: { version: string; pack: WardPack } | undefined, syncedAt: number) {
  const s = getState()
  const i = s.profiles.findIndex(x => same(x.me, was))
  // Nayi list me record badla ho to dobara login purane, atke hue profile ki jagah leta hai
  const old = s.profiles.filter(x => !(x.stale && sameName(next.me.nameEn, x.me.nameEn, x.me.nameHi)))
  const profiles = i < 0 ? [...old, next] : s.profiles.map((x, j) => (j === i ? next : x))
  set({
    profiles, syncedAt, active: i < 0 ? profiles.length - 1 : s.active,
    packs: pack ? { ...s.packs, [next.me.ward]: pack } : s.packs,
  })
}

let busy: Promise<boolean> | null = null
/** false = offline. Purana data waise ka waisa rehta hai. */
export function sync(): Promise<boolean> {
  busy ??= run().finally(() => (busy = null))
  return busy
}
async function run(): Promise<boolean> {
  for (let p of getState().profiles) {
    try {
      if (!p.token) {
        const q = { name: p.me.nameEn, epic4: epic4(p.me.epic)! }
        let r = await lookup(q)
        if (r.status !== 'ok') r = await lookup({ ...q, relative: p.me.relEn })
        if (r.status !== 'ok') continue
        const { me } = p
        p = { ...p, token: r.token }
        // Beech me logout ho gaya ho to pull() ko yeh token nahi milega aur woh kuch nahi likhega
        set({ profiles: getState().profiles.map(x => (!x.token && same(x.me, me) ? { ...x, token: r.token } : x)) })
      }
      await pull(p)
    } catch (e) {
      if (!p.token && (e as NetError).status === 404) {
        // APK banne ke baad server ki list badal gayi
        set({ profiles: getState().profiles.map(x => (!x.token && same(x.me, p.me) ? { ...x, stale: true } : x)) })
        continue
      }
      if ((e as NetError).status !== 401) return false
      set({ profiles: getState().profiles.map(x => (x.token === p.token ? { ...x, expired: true } : x)) })
    }
  }
  const { queue, profiles } = getState()
  const token = profiles.find(p => p.token && !p.expired)?.token
  if (queue.length && token)
    await call('POST', '/questions', { items: queue }, token).then(() => set({ queue: getState().queue.slice(queue.length) }), () => {})
  return true
}
