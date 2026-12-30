import assert from 'node:assert/strict'
import { createDecipheriv, createHash, pbkdf2Sync } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { registerHooks } from 'node:module'
import { test } from 'node:test'
import { answer } from './answer.ts'
import { train } from './nlu.ts'
import type { Me, WardPack } from './types.ts'
import { buildVault } from '../backend/src/vault.ts'

// App ka asli store.ts aur net.ts, sirf phone ki libraries nakli. disk = phone ki storage, jo app band hone par bhi rehti hai.
const disk: { key: string; keyFails: number; files: Record<string, string> } = { key: '', keyFails: 0, files: {} }
Object.assign(globalThis, { disk })
const fakes: Record<string, string> = {
  'react-native-keychain': `export const getGenericPassword = async () => { if (disk.keyFails-- > 0) throw new Error('keystore'); return disk.key && { password: disk.key } }
    export const setGenericPassword = async (_, k) => void (disk.key = k)`,
  'react-native-mmkv': `export const createMMKV = ({ encryptionKey: k }) => ({ getString: n => disk.files[k + n], set: (n, v) => void (disk.files[k + n] = v) })`,
  'react-native': `export const NativeModules = { Vault: { unlock: async s => globalThis.vault.unlock(s), ward: async n => globalThis.vault.ward(n) } }`,
  'react-native-blob-util': `export default { fs: { dirs: {}, readFile: async () => crypto.randomUUID() } }`,
  'llama.rn': `export const initLlama = 0, installJsi = 0`,
}
let launch = 0
registerHooks({
  resolve: (s, c, next) => {
    if (fakes[s]) return { url: 'data:text/javascript,' + encodeURIComponent(fakes[s]), shortCircuit: true }
    const r = next(s, c)
    return r.url.includes('/app/src/') ? { ...r, url: `${r.url.split('?')[0]}?launch=${launch}` } : r
  },
})
const open = async () => {
  launch++
  const [store, net] = await Promise.all(['store', 'net'].map(f => import(new URL(`../app/src/${f}.ts`, import.meta.url).href)))
  await store.openStore()
  return { ...store, ...net }
}

test('login ke baad app bina internet chalti hai', async () => {
  const seed = Object.entries(JSON.parse(readFileSync(new URL('../training/seed.json', import.meta.url), 'utf8')) as Record<string, string[]>).flatMap(([label, q]) => q.map(text => ({ text, label })))
  const me: Me = { ward: 7, part: 2, booth: 2, serial: 418, epic: 'XYZ0000000', nameEn: 'DEMO VOTER', nameHi: 'डेमो वोटर', relEn: 'DEMO PITA', relHi: 'डेमो पिता', relation: 'F', age: 35, sex: 'M', house: '10', area: 'Demo' }
  const pack: WardPack = { ward: 7, booths: [{ no: 2, station: '302', nameHi: 'डेमो स्कूल', nameEn: 'Demo School', male: 5, female: 4, total: 9 }], counts: [[2, 35, 'M', 5], [2, 40, 'F', 4]], faqs: [], candidates: [], model: train(seed, 1), llm: null }
  let online = true
  const sent: unknown[] = []
  globalThis.fetch = (async (url: string, o: RequestInit) => {
    if (!online) throw new TypeError('Network request failed')
    if (url.endsWith('/questions')) sent.push(...JSON.parse(String(o.body)).items)
    return Response.json(url.endsWith('/lookup') ? { status: 'ok', token: 't', me } : { me, version: 'v1', pack: url.includes('have=v1') ? null : pack })
  }) as typeof fetch

  let app = await open()
  assert.equal(await app.login({ name: 'demo voter', epic4: '0000' }), 'ok')

  // Internet band, app band karke dobara kholi. Upar se keystore pehli do baar fail.
  online = false
  disk.keyFails = 2
  app = await open()
  const cur = app.current(app.getState())
  assert.equal(cur.profile.me.serial, 418)
  for (const q of ['मेरा बूथ कहाँ है', 'mera booth kaha h', 'where is my booth']) assert.match(answer(q, cur.pack, cur.profile.me).text, /302/)
  app.enqueue({ text: 'kuch ajeeb sawal', lang: 'hing', intent: 'unknown', confidence: 0.1, disliked: false })
  assert.equal(await app.sync(), false)
  assert.equal(app.current(app.getState()).pack.booths.length, 1, 'fail hui sync se data nahi jana chahiye')

  // Internet wapas: ruke hue sawal chale jayein
  online = true
  app = await open()
  assert.equal(await app.sync(), true)
  assert.deepEqual([sent.length, app.getState().queue.length], [1, 0])

  // Sync ke beech logout: profile wapas nahi aani chahiye, app dobara kholne par bhi nahi
  const running = app.sync()
  app.logout()
  await running
  app = await open()
  assert.deepEqual([app.getState().profiles, app.getState().packs], [[], {}])
  assert.equal(await app.login({ name: 'demo voter', epic4: '0000' }), 'ok')
  assert.ok(app.current(app.getState()).pack, 'logout ke baad login par pack dobara aana chahiye')
})

test('Election AI: Hinglish app me screen Hinglish, awaaz Devanagari', async () => {
  const app = await open()
  const { ask } = await import(new URL('../app/src/ask.ts', import.meta.url).href)
  const { profile: { me }, pack } = app.current(app.getState())
  const before = app.getState().queue.length
  const a = await ask('बूथ नंबर दो में कितने वोटर हैं', { pack, me }, null, 'hing', { voice: true })
  assert.match(a.reply.text, /^Booth 2 me 9 voter hain/)
  assert.match(a.aloud, /^बूथ 2 में 9 वोटर हैं/)
  const yes = await ask('हाँ', { pack, me }, a.reply, 'hing', { voice: true })
  assert.deepEqual([yes.reply.report.booth.no, /[ऀ-ॿ]/.test(yes.reply.text), /[a-z]/.test(yes.aloud)], [2, false, false])
  assert.equal(app.getState().queue.length, before)
  const lost = await ask('कखग घङच', { pack, me }, null, 'hing', { voice: true })
  assert.deepEqual([lost.reply.understood, /\?\n.*[ऀ-ॿ]/.test(lost.aloud)], [false, true], 'na samjhe to sujhav bhi bole')
  assert.equal(app.getState().queue.length, before, 'aas-paas ki baat admin tak na jaye')
  await ask('कखग वोट घङच', { pack, me }, null, 'hing', { voice: true })
  assert.equal(app.getState().queue.length, before + 1, 'chunav ka na samjha sawal admin tak jaye')
})

/** Vault.kt jaisa hi, Node me */
function openVault(file: Buffer, secrets: string[]): string[] {
  const part = (label: string, dk: Buffer) => createHash('sha256').update(label).update(dk).digest()
  return secrets.flatMap(k => {
    const dk = pbkdf2Sync(k, file.subarray(12, 28), file.readUInt32BE(4), 32, 'sha256')
    for (let i = 28, n = file.readUInt32BE(8); n--; i += 24) {
      if (!file.subarray(i, i + 16).equals(part('tag', dk).subarray(0, 16))) continue
      const blob = file.subarray(file.readUInt32BE(i + 16), file.readUInt32BE(i + 16) + file.readUInt32BE(i + 20))
      const d = createDecipheriv('aes-256-gcm', part('key', dk), Buffer.alloc(12)).setAuthTag(blob.subarray(-16))
      return [d.update(blob.subarray(0, -16), undefined, 'utf8') + d.final('utf8')]
    }
    return []
  })
}

test('pehla login bhi bina internet, APK ki band list se', async () => {
  const v = (x: Partial<Me>): Me => ({ ward: 7, part: 2, booth: 2, serial: 1, epic: 'XYZ0001234', nameEn: 'DEMO VOTER', nameHi: 'डेमो वोटर', relEn: 'RAMESH', relHi: 'रमेश', relation: 'F', age: 35, sex: 'M', house: '10', area: 'Demo', ...x })
  const list = [v({}), v({ serial: 2, epic: 'ABC5551234', relEn: 'SURESH', relHi: 'सुरेश' }), v({ serial: 3, epic: 'XYZ0009999', nameEn: 'A RAJJAK', nameHi: 'अ° रज्जाक' }), v({ serial: 4, epic: null, nameEn: 'BINA EPIC', nameHi: 'बिना एपिक' })]
  const file = await buildVault(list, 10)
  for (const secret of ['DEMO', 'RAMESH', 'XYZ000', 'BINA', 'डेमो']) assert.ok(!file.includes(secret), `${secret} khula hua nahi dikhna chahiye`)
  const pack = { ward: 7, booths: [], counts: [], faqs: [], candidates: [], llm: null }
  Object.assign(globalThis, { vault: { unlock: (s: string[]) => openVault(file, s), ward: () => JSON.stringify({ version: 'apk', pack, built: 5 }) } })
  let online = false
  let record: Me | null = list[2]!
  const asked: string[] = []
  globalThis.fetch = (async (url: string, o: RequestInit) => {
    if (!online) throw new TypeError('Network request failed')
    asked.push(url.replace(/.*\/api/, ''))
    if (url.endsWith('/lookup')) return record ? Response.json({ status: 'ok', token: 'server', me: record }) : Response.json({ code: 'not_found' }, { status: 404 })
    assert.equal((o.headers as Record<string, string>).authorization, 'Bearer server')
    return Response.json({ me: record, version: 'v2', pack: { ...pack, ward: 7 } })
  }) as typeof fetch
  disk.key = ''
  disk.files = {}
  let app = await open()
  const fails = async (q: object) => assert.rejects(app.login(q), (e: { code: string }) => e.code === 'not_found')
  await fails({ name: 'demo voter', epic4: '1235' })
  await fails({ name: 'koi aur', epic4: '1234' })
  await fails({ name: 'demo voter', epic4: '1234', relative: 'mahesh' })
  assert.equal(await app.login({ name: 'demo voter', epic4: '1234' }), 'need_relative', 'do log mile to andaza nahi')
  assert.equal(await app.login({ name: 'डेमो वोटर', epic4: '1234', relative: 'suresh' }), 'ok')
  assert.equal(app.current(app.getState()).profile.me.serial, 2)
  app.logout()
  assert.equal(await app.login({ name: 'Abdul Razzak', epic4: '9999' }), 'ok')
  app = await open()
  let cur = app.current(app.getState())
  assert.deepEqual([cur.profile.me, cur.profile.token, cur.pack.ward, app.getState().syncedAt], [list[2], '', 7, 5])

  // Internet aaya: khud server se jude, token mile
  assert.equal(await app.sync(), false)
  online = true
  assert.equal(await app.sync(), true)
  cur = app.current(app.getState())
  assert.deepEqual([cur.profile.token, cur.profile.stale, app.getState().packs[7].version, app.getState().profiles.length], ['server', false, 'v2', 1])
  assert.deepEqual(asked, ['/lookup', '/sync?have=apk'])

  // Server ki list se hat chuka voter: offline login ho jaye, par internet aane par chetavni
  app.logout()
  online = false
  await app.login({ name: 'a rajjak', epic4: '9999' })
  online = true
  record = null
  await app.sync()
  assert.deepEqual(app.getState().profiles.map((p: { stale: boolean }) => p.stale), [true])
})
