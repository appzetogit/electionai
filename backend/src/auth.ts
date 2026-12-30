import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto'
import { col } from './db.ts'

export const sha = (s: string) => createHash('sha256').update(s).digest('hex')
export const newToken = () => randomBytes(32).toString('base64url')

export function hashPassword(pw: string): string {
  const salt = randomBytes(16)
  return `${salt.toString('hex')}:${scryptSync(pw, salt, 64).toString('hex')}`
}
export function checkPassword(pw: string, stored: string): boolean {
  const [salt, hash] = stored.split(':')
  return timingSafeEqual(scryptSync(pw, Buffer.from(salt!, 'hex'), 64), Buffer.from(hash!, 'hex'))
}
const DUMMY = hashPassword('x')

export async function login(username: string, password: string): Promise<string | null> {
  const a = await col('admins').findOne({ _id: username })
  if (!checkPassword(password, a?.password ?? DUMMY) || !a) return null
  const token = newToken()
  await col('sessions').insertOne({ _id: sha(token), admin: a._id, expires: new Date(Date.now() + 7 * 864e5) })
  return token
}
/** Login kiye hue admin ka username. Expire hue sessions MongoDB khud hatata hai, par usme der ho sakti hai, isliye yahan bhi jaanch. */
export const adminOf = async (token: string | undefined): Promise<string | undefined> =>
  token ? (await col('sessions').findOne({ _id: sha(token), expires: { $gt: new Date() } }))?.admin : undefined
