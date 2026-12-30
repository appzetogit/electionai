import { createCipheriv, createHash, pbkdf2, randomBytes } from 'node:crypto'
import { promisify } from 'node:util'
import { nameKeys } from '../../shared/normalize.ts'
import { epic4, packMe } from '../../shared/pick.ts'
import type { Me } from '../../shared/types.ts'

/**
 * Offline login ki file. Har record us voter ke naam + EPIC ke aakhri 4 ank se bani chaabi se band hai.
 * Khulti hai app ke Vault.kt me; format badlein to dono jagah.
 *   "ESV1" | iterations u32 | ginti u32 | salt 16 | ginti x (tag 16, offset u32, length u32) | AES-256-GCM blobs
 * ponytail: 4 ank + naam ki chaabi chhoti hai. Aam aadmi ya APK kholne wala list nahi padh sakta, par jaankaar achhe computer se
 * andaze laga kar khol sakta hai. Poora voter card number maanga jaye to yeh raasta bhi band ho jata hai.
 */
export const ITERATIONS = 100_000
const kdf = promisify(pbkdf2)
const part = (label: string, dk: Buffer) => createHash('sha256').update(label).update(dk).digest()

export async function buildVault(voters: Me[], iterations = ITERATIONS): Promise<Buffer> {
  const groups = new Map<string, Me[]>()
  for (const v of voters) {
    const last = epic4(v.epic)
    if (last?.length !== 4) continue // app 4 ank maangti hai, inke bina online login bhi nahi hota
    for (const k of new Set([...nameKeys(v.nameEn), ...nameKeys(v.nameHi)])) {
      const id = `${last}|${k}`
      groups.set(id, [...(groups.get(id) ?? []), v])
    }
  }
  const salt = randomBytes(16)
  const entries = await Promise.all([...groups].map(async ([secret, rows]) => {
    const dk = await kdf(secret, salt, iterations, 32, 'sha256')
    // Har chaabi sirf ek baar istemal hoti hai (salt har build me naya), isliye nonce shunya theek hai
    const c = createCipheriv('aes-256-gcm', part('key', dk), Buffer.alloc(12))
    return { tag: part('tag', dk).subarray(0, 16), blob: Buffer.concat([c.update(JSON.stringify(rows.map(packMe)), 'utf8'), c.final(), c.getAuthTag()]) }
  }))
  entries.sort((a, b) => Buffer.compare(a.tag, b.tag)) // kram se kisi voter ka pata na chale
  const head = Buffer.alloc(12)
  head.write('ESV1')
  head.writeUInt32BE(iterations, 4)
  head.writeUInt32BE(entries.length, 8)
  let at = 28 + entries.length * 24
  const index = entries.map(e => {
    const row = Buffer.alloc(24)
    e.tag.copy(row)
    row.writeUInt32BE(at, 16)
    row.writeUInt32BE(e.blob.length, 20)
    at += e.blob.length
    return row
  })
  return Buffer.concat([head, salt, ...index, ...entries.map(e => e.blob)])
}
