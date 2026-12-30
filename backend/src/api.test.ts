import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { after, test } from 'node:test'
import { stop } from './test-db.ts'

after(stop)
process.env.ADMIN_PASSWORD = 'test-password-1'
const xlsx = resolve(import.meta.dirname, '../../Ward_33(1).xlsx')

const { buildApp } = await import('./server.ts')
const { col } = await import('./db.ts')
const { dataset, trainAndPublish } = await import('./train.ts')
const { training } = await import('./trainer.ts')
const { bump } = await import('./pack.ts')
const { applyRows, parseExcel } = await import('./excel.ts')
await import('./create-admin.ts')
const app = await buildApp()

let cookie = ''
const call = async (method: string, url: string, body?: unknown, headers: Record<string, string> = {}) => {
  const r = await app.inject({ method: method as 'GET', url, payload: body as object, headers: { ...(url.includes('/admin') ? { cookie } : {}), ...headers } })
  return { status: r.statusCode, body: r.headers['content-type']?.includes('application/json') ? r.json() : r.body, headers: r.headers }
}
const lookup = (b: object) => call('POST', '/api/lookup', { device: 'device-test-1', ...b })
const idle = async () => {
  do await new Promise(r => setTimeout(r, 200))
  while (training.running || training.pending)
}

test('admin ke bina kuch nahi khulta', async () => {
  for (const u of ['voters', 'users', 'dashboard', 'training/export', 'me']) assert.equal((await call('GET', `/api/admin/${u}`)).status, 401)
  assert.equal((await call('POST', '/api/admin/login', { username: 'admin', password: 'galat' })).status, 401)
  const r = await call('POST', '/api/admin/login', { username: 'admin', password: 'test-password-1' })
  assert.equal(r.status, 200)
  assert.match(String(r.headers['set-cookie']), /HttpOnly; SameSite=Strict/)
  cookie = String(r.headers['set-cookie']).split(';')[0]!
})

test('Excel -> voters -> model -> login -> sync', { skip: !existsSync(xlsx) && 'Excel file nahi hai' }, async () => {
  const b = '----x'
  const upload = (buf: Buffer) => app.inject({ method: 'POST', url: '/api/admin/uploads', headers: { cookie, 'content-type': `multipart/form-data; boundary=${b}` }, payload: Buffer.concat([Buffer.from(`--${b}\r\nContent-Disposition: form-data; name="file"; filename="w.xlsx"\r\n\r\n`), buf, Buffer.from(`\r\n--${b}--`)]) })
  assert.equal((await upload(Buffer.from('yeh excel nahi hai'))).statusCode, 400)
  const up = (await upload(readFileSync(xlsx))).json()
  assert.deepEqual([up.summary.total, up.summary.booths, up.summary.warnings['EPIC number khaali'], up.summary.errorCount], [11603, 10, 450, 0])
  assert.equal(await col('voters').countDocuments(), 0, 'preview se data nahi badalna chahiye')
  assert.equal((await call('POST', `/api/admin/uploads/${up.id}/apply`)).status, 200)
  assert.equal(await col('voters').countDocuments(), 11603)
  await idle()
  assert.equal(training.error, null)
  assert.equal(await col('models').countDocuments({ status: 'active' }), 1)

  // EPIC se
  const v = (await col('voters').findOne({ epic4: { $ne: null }, part: 7, name_en: / / }, { hint: { $natural: 1 } }))!
  const ok = await lookup({ name: v.name_en.toLowerCase(), epic4: v.epic4 })
  assert.equal(ok.body.me.epic, v.epic)
  assert.equal((await lookup({ name: v.name_hi, epic4: v.epic4, device: 'device-test-2' })).body.me.epic, v.epic, 'Hindi naam se bhi')
  const wrong = await lookup({ name: v.name_en, epic4: v.epic4 === '0000' ? '1111' : '0000' })
  assert.equal(wrong.status, 404)
  assert.equal((await lookup({ name: v.name_en })).status, 404, 'sirf naam se kabhi nahi')
  assert.equal((await lookup({ name: v.name_en, relative: v.rel_en, age: v.age })).status, 404, 'EPIC wale ko pita/umar ke raaste se nahi')

  // Sync
  const auth = { authorization: `Bearer ${ok.body.token}` }
  assert.equal((await call('GET', '/api/sync')).status, 401)
  const s1 = (await call('GET', '/api/sync', undefined, auth)).body
  assert.equal(s1.pack.booths.length, 10)
  assert.equal(s1.pack.counts.reduce((n: number, c: number[]) => n + c[3]!, 0), 11603)
  assert.ok(!JSON.stringify(s1.pack).includes(v.name_en), 'package me kisi voter ka naam nahi')
  assert.equal((await call('GET', `/api/sync?have=${s1.version}`, undefined, auth)).body.pack, null)

  // Sawal: number chhupe, doosre vyakti wale save na hon
  await call('POST', '/api/questions', { items: [
    { text: 'mera card ABC1234567 kaha milega', lang: 'hing', intent: 'unknown', confidence: 0.2, disliked: false },
    { text: 'ramesh ka booth', lang: 'hing', intent: 'other_person', confidence: 0.9, disliked: true }] }, auth)
  assert.deepEqual((await col('questions').find().toArray()).map(q => q.text), ['mera card #### kaha milega'])
  assert.ok(!JSON.stringify(await col('questions').find().toArray()).toLowerCase().includes('1234567'))

  // Sikhana: naya FAQ publish -> training -> model use pehchane
  const faq = (await call('GET', '/api/admin/faqs')).body.find((f: { questions: string[] }) => f.questions[0] === 'nota kya hai')
  assert.equal((await call('PUT', `/api/admin/faqs/${faq.id}`, { ...faq, published: true })).status, 200)
  const date = (await call('GET', '/api/admin/faqs')).body.find((f: { hi: string }) => f.hi.includes('___'))
  assert.equal((await call('PUT', `/api/admin/faqs/${date.id}`, { ...date, published: true })).status, 400, 'adhoora FAQ publish nahi')
  await idle()
  const t = await call('POST', '/api/admin/try', { text: 'ye nota kya hota hai', ward: 33 })
  assert.equal(t.body.intent, `faq:${faq.id}`)
  const named = await call('POST', '/api/admin/try', { text: 'नुरानी मदरसा कहाँ है', ward: 33 })
  assert.match(named.body.text, /216[\s\S]*217/)

  // Inbox: sawal sikhao, aage se woh samajh aaye
  const inbox = (await call('GET', '/api/admin/questions')).body
  assert.equal((await call('POST', `/api/admin/questions/${inbox[0].id}`, { label: 'faq:99999' })).status, 400)
  assert.equal((await call('POST', `/api/admin/questions/${inbox[0].id}`, { label: 'my_epic' })).status, 200)
  assert.equal((await call('GET', '/api/admin/questions')).body.length, 0)

  // Users aur voters ki khoj
  const users = async (q: string) => (await call('GET', `/api/admin/users?q=${encodeURIComponent(q)}`)).body
  assert.deepEqual([(await users('')).total, (await users(v.name_hi)).total, (await users('zzzz')).total], [2, 2, 0])
  assert.equal((await users(v.name_en)).rows[0].serial, v.serial)
  assert.deepEqual((await call('GET', '/api/admin/dashboard')).body.byBooth, [{ ward: 33, booth: v.booth, n: 2 }])
  const found = (await call('GET', `/api/admin/voters?q=${v.epic.toLowerCase()}`)).body
  assert.deepEqual([found.total, found.rows[0].name_en], [1, v.name_en])
  assert.equal((await call('GET', '/api/admin/voters?q=.*')).body.total, 0, 'khoj ka text regex ki tarah na chale')

  // Dobara upload: English booth naam rahe. Beech me fail ho to purana data poora rahe.
  await call('PUT', '/api/admin/booths/33/1', { nameEn: 'Test School' })
  const { rows } = await parseExcel(readFileSync(xlsx))
  await applyRows(rows)
  await assert.rejects(applyRows([...rows.slice(0, 5000), rows[0]!]))
  assert.equal(await col('voters').countDocuments(), 11603)
  assert.equal((await call('GET', '/api/admin/booths')).body[0].nameEn, 'Test School')
  await idle()
  assert.equal((await call('POST', '/api/admin/try', { text: inbox[0].text, ward: 33 })).body.intent, 'my_epic', 'sikhaya hua sawal AI ko aana chahiye')

  // Kharab data se bana model publish na ho
  const good = (await col('models').findOne({ status: 'active' }))!._id
  const d = await dataset()
  const bad2 = await trainAndPublish('kharab', { ...d, training: d.training.map((e, i) => ({ ...e, label: d.training[(i * 7) % d.training.length]!.label })) })
  assert.equal(bad2.published, false)
  assert.equal((await col('models').findOne({ status: 'active' }))!._id, good)
  bump()

  // Export me asli voter na ho
  const ex = await call('GET', '/api/admin/training/export')
  assert.ok(!String(ex.body).includes(v.epic) && !String(ex.body).includes(v.name_en))
  const rowsOut = String(ex.body).split('\n').map(l => JSON.parse(l).messages.map((m: { content: string }) => m.content))
  assert.ok(rowsOut.length > 400 && rowsOut.every(([, , d]) => /^[0-6]$/.test(d)))
  const [opts, , digit] = rowsOut.find(([, q]) => q === 'nota ka matlab kya hai')!
  assert.match(opts, new RegExp(`\\n${digit}\\. nota kya hai\\n`), 'sahi option ka number')

  // Rate limit aur data hatana
  for (let i = 0; i < 8; i++) await lookup({ name: 'koi nahi', epic4: '1234' })
  assert.equal((await lookup({ name: v.name_en, epic4: v.epic4 })).status, 429)
  assert.equal((await call('DELETE', '/api/me', undefined, auth)).status, 200)
  assert.equal((await call('GET', '/api/sync', undefined, auth)).status, 401)
})
