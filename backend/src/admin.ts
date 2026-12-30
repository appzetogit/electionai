import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import type { FastifyInstance } from 'fastify'
import { ObjectId } from 'mongodb'
import { z } from 'zod'
import { answer, askText, guesses, INTENTS, llmPick } from '../../shared/answer.ts'
import { predict } from '../../shared/nlu.ts'
import { detectLang, fold } from '../../shared/normalize.ts'
import type { Me } from '../../shared/types.ts'
import { adminOf, checkPassword, hashPassword, login, sha } from './auth.ts'
import { col, DATA, nextId, out, tx, type Doc } from './db.ts'
import { AppError } from './errors.ts'
import { applyRows, parseExcel, summarize } from './excel.ts'
import { addFailure, failures } from './lookup.ts'
import { activeModel, boothRows, bump, faqRows, wardPack } from './pack.ts'
import { dataset } from './train.ts'
import { scheduleTraining, training } from './trainer.ts'

const COOKIE = 'sarthi_admin'
const PAGE = 25
const Page = z.object({ q: z.string().trim().max(60).default(''), page: z.coerce.number().int().min(1).default(1), ward: z.coerce.number().int().optional(), booth: z.coerce.number().int().optional() })
const Id = z.object({ id: z.coerce.number().int() })
const Oid = z.object({ id: z.string().regex(/^[0-9a-f]{24}$/).transform(s => new ObjectId(s)) }) // users aur sawal
const FaqBody = z.object({
  questions: z.array(z.string().trim().min(2).max(200)).min(3, 'Kam se kam 3 tarah se sawal likhein').max(50),
  hi: z.string().trim().min(2).max(2000), hing: z.string().trim().max(2000), en: z.string().trim().max(2000), published: z.boolean(),
}).refine(f => !f.published || ![f.hi, f.hing, f.en].some(t => t.includes('___')), 'Publish karne se pehle ___ ki jagah sahi jaankari bharein')
const CandidateBody = z.object({ ward: z.number().int().min(1), name: z.string().trim().min(2).max(100), party: z.string().trim().max(100), symbol: z.string().trim().max(100), about: z.string().trim().max(500) })
const LlmBody = z.object({
  name: z.string().trim().min(2).max(80), url: z.url({ protocol: /^https$/ }).refine(u => new URL(u).pathname.endsWith('.gguf'), '.gguf file ka link dalein'),
  sha256: z.string().trim().toLowerCase().regex(/^[0-9a-f]{64}$/, 'SHA256 64 akshar ka hota hai'), size: z.number().int().positive(), minRamGb: z.number().min(2).max(24),
})
/** App user ke saath uska voter record */
const VOTER = { $lookup: { from: 'voters', localField: 'voter_key', foreignField: '_id', as: 'v' } }
/** Test box ke liye banawati voter */
const DEMO: Me = { ward: 0, part: 1, booth: 1, serial: 101, epic: 'XYZ0000000', nameEn: 'DEMO VOTER', nameHi: 'डेमो वोटर', relEn: 'DEMO PITA', relHi: 'डेमो पिता', relation: 'F', age: 35, sex: 'M', house: '10', area: 'Demo Colony' }

export async function adminRoutes(app: FastifyInstance) {
  app.addHook('onRequest', async req => {
    if (req.url.split('?')[0]!.endsWith('/admin/login')) return
    if (!(await adminOf(req.cookies[COOKIE]))) throw new AppError(401, 'login', 'Login karein.')
  })

  app.post('/login', async (req, reply) => {
    const b = z.object({ username: z.string().max(60), password: z.string().max(200) }).parse(req.body)
    const keys = [`a:${req.ip}`, `au:${b.username}`]
    if (keys.some(k => failures(k) >= 10)) throw new AppError(429, 'too_many', 'Bahut baar galat password. 15 minute baad try karein.')
    const token = await login(b.username, b.password)
    if (!token) {
      keys.forEach(k => addFailure(k, 15))
      throw new AppError(401, 'bad_login', 'Username ya password galat hai.')
    }
    reply.setCookie(COOKIE, token, { path: '/', httpOnly: true, sameSite: 'strict', secure: process.env.HTTPS === '1', maxAge: 7 * 86400 })
    return { ok: true }
  })
  app.post('/logout', async (req, reply) => {
    await col('sessions').deleteOne({ _id: sha(req.cookies[COOKIE]!) })
    reply.clearCookie(COOKIE, { path: '/' })
    return { ok: true }
  })
  app.get('/me', async req => ({ username: await adminOf(req.cookies[COOKIE]), intents: INTENTS, wards: (await col('booths').distinct('ward')).sort((a, b) => a - b) }))
  app.post('/password', async req => {
    const b = z.object({ old: z.string().max(200), next: z.string().min(10, 'Naya password kam se kam 10 akshar ka ho').max(200) }).parse(req.body)
    const a = (await col('admins').findOne({ _id: await adminOf(req.cookies[COOKIE]) }))!
    if (!checkPassword(b.old, a.password)) throw new AppError(400, 'bad_password', 'Purana password galat hai.')
    await col('admins').updateOne({ _id: a._id }, { $set: { password: hashPassword(b.next) } })
    await col('sessions').deleteMany({ admin: a._id, _id: { $ne: sha(req.cookies[COOKIE]!) } })
    return { ok: true }
  })

  app.get('/dashboard', async () => {
    const week = { last_seen: { $gt: Date.now() - 7 * 864e5 } }
    const [voters, booths, users, active, questions, faqs, drafts, model, byBooth] = await Promise.all([
      col('voters').countDocuments(), col('booths').countDocuments(), col('app_users').countDocuments(), col('app_users').countDocuments(week),
      col('questions').countDocuments({ status: 'new' }), col('faqs').countDocuments({ published: true }), col('faqs').countDocuments({ published: false }),
      col('models').findOne({ status: 'active' }, { projection: { accuracy: 1, created: 1 } }),
      col('app_users').aggregate([
        VOTER, { $unwind: '$v' }, { $group: { _id: { ward: '$v.ward', booth: '$v.booth' }, n: { $sum: 1 } } }, { $sort: { _id: 1 } }, { $project: { _id: 0, ward: '$_id.ward', booth: '$_id.booth', n: 1 } },
      ]).toArray(),
    ])
    return { voters, booths, users, active, questions, faqs, drafts, model: model && out(model), training, byBooth }
  })

  // ponytail: naam ki khoj poori list dekhti hai (11,600 par theek). Lakhon voters hon to search par index.
  const like = (q: string) => new RegExp(RegExp.escape(` ${fold(q) || q.toLowerCase()}`))
  app.get('/users', async req => {
    const p = Page.parse(req.query)
    const voter = [VOTER, { $unwind: { path: '$v', preserveNullAndEmptyArrays: true } }]
    const [r] = await col('app_users').aggregate([
      { $match: p.ward == null ? {} : { ward: p.ward } }, { $sort: { last_seen: -1, _id: 1 } },
      ...(p.q ? [...voter, { $match: { 'v.search': like(p.q) } }] : []),
      { $facet: { total: [{ $count: 'n' }], rows: [{ $skip: (p.page - 1) * PAGE }, { $limit: PAGE }, ...(p.q ? [] : voter)] } },
    ]).toArray()
    return {
      total: r!.total[0]?.n ?? 0,
      // v na ho = nayi list me yeh voter nahi hai
      rows: r!.rows.map(({ _id: id, ward, created, last_seen, v = {} }: Doc) => ({
        id, ward, created, last_seen, name_en: v.name_en ?? null, name_hi: v.name_hi ?? null, booth: v.booth ?? null, part: v.part ?? null, serial: v.serial ?? null, age: v.age ?? null, sex: v.sex ?? null,
      })),
    }
  })
  app.delete('/users/:id', async req => {
    await col('app_users').deleteOne({ _id: Oid.parse(req.params).id })
    return { ok: true }
  })

  app.get('/voters', async req => {
    const p = Page.parse(req.query)
    const where = { ...(p.ward != null && { ward: p.ward }), ...(p.booth != null && { booth: p.booth }), ...(p.q && { $or: [{ search: like(p.q) }, { epic: p.q.toUpperCase() }] }) }
    const [total, rows] = await Promise.all([
      col('voters').countDocuments(where),
      col('voters').find(where, { projection: { search: 0, epic4: 0, rel_hi: 0 } }).sort({ ward: 1, part: 1, serial: 1, _id: 1 }).skip((p.page - 1) * PAGE).limit(PAGE).toArray(),
    ])
    return { total, rows: rows.map(out) }
  })

  app.get('/booths', async () => boothRows())
  app.put('/booths/:ward/:no', async req => {
    const p = z.object({ ward: z.coerce.number().int(), no: z.coerce.number().int() }).parse(req.params)
    const { nameEn } = z.object({ nameEn: z.string().trim().max(200) }).parse(req.body)
    await col('booths').updateOne({ _id: `${p.ward}:${p.no}` }, { $set: { name_en: nameEn || null } })
    bump()
    scheduleTraining('Booth ka naam badla')
    return { ok: true }
  })

  app.get('/candidates', async () => (await col('candidates').find().sort({ ward: 1, name: 1 }).toArray()).map(out))
  app.post('/candidates', async req => {
    const c = CandidateBody.parse(req.body)
    await col('candidates').insertOne({ _id: await nextId('candidates'), ...c })
    bump()
    return { ok: true }
  })
  app.put('/candidates/:id', async req => {
    const c = CandidateBody.parse(req.body)
    await col('candidates').updateOne({ _id: Id.parse(req.params).id }, { $set: c })
    bump()
    return { ok: true }
  })
  app.delete('/candidates/:id', async req => {
    await col('candidates').deleteOne({ _id: Id.parse(req.params).id })
    bump()
    return { ok: true }
  })

  app.get('/faqs', async () => faqRows(false))
  app.post('/faqs', async req => {
    const f = FaqBody.parse(req.body)
    const id = await nextId('faqs')
    await col('faqs').insertOne({ _id: id, ...f })
    bump()
    if (f.published) scheduleTraining('Naya FAQ')
    return { id }
  })
  app.put('/faqs/:id', async req => {
    const f = FaqBody.parse(req.body)
    await col('faqs').updateOne({ _id: Id.parse(req.params).id }, { $set: f })
    bump()
    scheduleTraining('FAQ badla')
    return { ok: true }
  })
  app.delete('/faqs/:id', async req => {
    const { id } = Id.parse(req.params)
    await col('examples').deleteMany({ label: `faq:${id}` })
    await col('faqs').deleteOne({ _id: id })
    bump()
    scheduleTraining('FAQ hataya')
    return { ok: true }
  })

  app.get('/uploads', async () => (await col('uploads').find().sort({ _id: -1 }).limit(50).toArray()).map(out))
  app.post('/uploads', async req => {
    const f = await req.file()
    if (!f) throw new AppError(400, 'no_file', 'File chunein.')
    const buf = await f.toBuffer()
    // ponytail: parsing server process me hi hoti hai (11,600 rows ~1s). Lakhon rows aayein to train.ts jaisa alag process.
    const summary = await summarize(await parseExcel(buf))
    const id = await nextId('uploads')
    writeFileSync(uploadFile(id), buf)
    await col('uploads').insertOne({ _id: id, filename: f.filename.slice(0, 200), status: 'preview', summary, created: Date.now() })
    return { id, summary }
  })
  const uploadFile = (id: number) => resolve(DATA, 'uploads', `${id}.xlsx`)
  // Purani upload ko dobara apply karna hi rollback hai
  app.post('/uploads/:id/apply', async req => {
    const { id } = Id.parse(req.params)
    if (!(await col('uploads').findOne({ _id: id }))) throw new AppError(404, 'no_upload', 'Upload nahi mila.')
    if (!existsSync(uploadFile(id))) throw new AppError(410, 'no_file', 'Is upload ki Excel file is computer par nahi hai. File dobara upload karein.')
    const { rows } = await parseExcel(readFileSync(uploadFile(id)))
    await applyRows(rows)
    await col('uploads').updateMany({ status: 'applied' }, { $set: { status: 'old' } })
    await col('uploads').updateOne({ _id: id }, { $set: { status: 'applied' } })
    bump()
    scheduleTraining('Excel upload', 0)
    return { ok: true, total: rows.length }
  })

  app.get('/questions', async req => {
    const { status } = z.object({ status: z.enum(['new', 'done', 'ignored']).default('new') }).parse(req.query)
    return (await col('questions').find({ status }).sort({ disliked: -1, times: -1, _id: -1 }).limit(200).toArray()).map(out)
  })
  app.post('/questions/:id', async req => {
    const _id = Oid.parse(req.params).id
    const { label } = z.object({ label: z.string().max(40).nullable() }).parse(req.body)
    const q = await col('questions').findOne({ _id })
    if (!q) throw new AppError(404, 'no_question', 'Sawal nahi mila.')
    if (label === null) await col('questions').updateOne({ _id }, { $set: { status: 'ignored' } })
    else {
      if (!INTENTS[label] && !(await col('faqs').findOne({ _id: Number(label.replace('faq:', '')) }))) throw new AppError(400, 'bad_label', 'Yeh jawab maujood nahi hai.')
      await col('examples').updateOne({ _id: q.text }, { $set: { label, created: Date.now() } }, { upsert: true })
      await col('questions').updateOne({ _id }, { $set: { status: 'done' } })
      scheduleTraining('Sawal sikhaya')
    }
    return { ok: true }
  })

  app.get('/models', async () => ({
    training,
    llm: (await col('settings').findOne({ _id: 'llm' }))?.value ?? null,
    rows: (await col('models').find({}, { projection: { model: 0 } }).sort({ _id: -1 }).toArray()).map(out),
  }))
  app.post('/models/train', async () => {
    scheduleTraining('Admin ne chalaya', 0)
    return { ok: true }
  })
  app.post('/models/:id/activate', async req => {
    const { id } = Id.parse(req.params)
    if (!(await col('models').findOne({ _id: id }, { projection: { _id: 1 } }))) throw new AppError(404, 'no_model', 'Model nahi mila.')
    await tx(async session => {
      await col('models').updateMany({ status: 'active' }, { $set: { status: 'old' } }, { session })
      await col('models').updateOne({ _id: id }, { $set: { status: 'active' } }, { session })
    })
    bump()
    return { ok: true }
  })
  app.post('/try', async req => {
    const b = z.object({ text: z.string().trim().min(1).max(300), ward: z.number().int() }).parse(req.body)
    const p = await wardPack(b.ward)
    if (!p) throw new AppError(409, 'no_model', 'Pehle Excel upload karein, model apne aap banega.')
    const booth = p.pack.booths[0]?.no ?? 1
    return answer(b.text, p.pack, { ...DEMO, ward: b.ward, booth, part: booth })
  })

  app.put('/llm', async req => {
    const llm = LlmBody.nullable().parse((req.body as { llm: unknown }).llm)
    if (llm) await col('settings').updateOne({ _id: 'llm' }, { $set: { value: llm } }, { upsert: true })
    else await col('settings').deleteOne({ _id: 'llm' })
    bump()
    return { ok: true }
  })

  /** Colab fine-tuning ke liye: sawal, uske options aur sahi option ka number. Isme voters ka koi data nahi hota. */
  app.get('/training/export', async (_req, reply) => {
    const model = await activeModel()
    if (!model) throw new AppError(409, 'no_model', 'Pehle Excel upload karein.')
    const [faqs, { training: rows }] = await Promise.all([faqRows(true), dataset()])
    const lines = rows.map(({ text, label }) => {
      const lang = detectLang(text)
      const right = askText(label, lang, faqs)
      // Kram mila do, warna LLM hamesha "1" bolna seekh lega: chhota model apne seekhe hue sawal par pehla andaza sahi hi deta hai
      const options = [...new Set([...(right ? [right] : []), ...guesses(predict(model, text).top, lang, faqs)])].slice(0, 6).sort((a, b) => (sha(text + a) < sha(text + b) ? -1 : 1))
      return JSON.stringify({ messages: [{ role: 'system', content: llmPick(options) }, { role: 'user', content: text }, { role: 'assistant', content: String(right ? options.indexOf(right) + 1 : 0) }] })
    })
    return reply.header('content-type', 'application/x-ndjson').header('content-disposition', 'attachment; filename="sarthi-training.jsonl"').send(lines.join('\n'))
  })
}
