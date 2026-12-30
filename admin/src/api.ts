import { notifications } from '@mantine/notifications'
import { useCallback, useEffect, useState } from 'react'

export async function api<T = unknown>(method: string, path: string, body?: unknown): Promise<T> {
  const form = body instanceof FormData
  const r = await fetch(`/api/admin/${path}`, {
    method,
    headers: body && !form ? { 'content-type': 'application/json' } : {},
    body: form ? body : body ? JSON.stringify(body) : undefined,
  }).catch(() => {
    throw new Error('Server se connection nahi hua. Kya backend chal raha hai?')
  })
  const data = await r.json().catch(() => ({ message: 'Server ka jawab samajh nahi aaya.' }))
  if (r.status === 401 && path !== 'login' && path !== 'me') location.reload()
  if (!r.ok) throw new Error(data.message)
  return data
}

export const fail = (e: unknown) => void notifications.show({ color: 'red', title: 'Nahi hua', message: (e as Error).message })
export const done = (message: string) => void notifications.show({ color: 'teal', message })

/** Kaam karo, safalta ya galti dono dikhao. true = ho gaya. */
export async function act(fn: () => Promise<unknown>, message: string): Promise<boolean> {
  try {
    await fn()
    done(message)
    return true
  } catch (e) {
    fail(e)
    return false
  }
}

/** GET + reload. `every` do to utne ms me khud refresh hota hai. */
export function useGet<T>(path: string, every = 0) {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState<string | null>(null)
  const reload = useCallback(() => {
    api<T>('GET', path).then(d => (setData(d), setError(null)), e => setError((e as Error).message))
  }, [path])
  useEffect(() => {
    let live = true
    api<T>('GET', path).then(d => live && (setData(d), setError(null)), e => live && setError((e as Error).message))
    const t = every ? setInterval(reload, every) : 0
    return () => {
      live = false
      clearInterval(t)
    }
  }, [path, every, reload])
  return { data, error, reload }
}

export const nf = (n: number) => n.toLocaleString('en-IN')
export const dt = (ms: number) => new Date(ms).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })
export const pct = (n: number) => `${(n * 100).toFixed(1)}%`

export interface MeInfo { username: string; intents: Record<string, string>; wards: number[] }
export interface Faq { id: number; questions: string[]; hi: string; hing: string; en: string; published: boolean }
export interface Training { running: boolean; pending: string | null; error: string | null }
