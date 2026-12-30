import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { registerHooks } from 'node:module'
import { test } from 'node:test'
import { answer } from './answer.ts'
import { train } from './nlu.ts'
import type { Me, WardPack } from './types.ts'

// App ka asli store.ts aur net.ts, sirf phone ki libraries nakli. disk = phone ki storage, jo app band hone par bhi rehti hai.
const disk: { key: string; keyFails: number; files: Record<string, string> } = { key: '', keyFails: 0, files: {} }
Object.assign(globalThis, { disk })
const fakes: Record<string, string> = {
  'react-native-keychain': `export const getGenericPassword = async () => { if (disk.keyFails-- > 0) throw new Error('keystore'); return disk.key && { password: disk.key } }
    export const setGenericPassword = async (_, k) => void (disk.key = k)`,
  'react-native-mmkv': `export const createMMKV = ({ encryptionKey: k }) => ({ getString: n => disk.files[k + n], set: (n, v) => void (disk.files[k + n] = v) })`,
  'react-native-blob-util': `export default { fs: { readFile: async () => crypto.randomUUID() } }`,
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
