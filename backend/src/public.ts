import type { FastifyInstance, FastifyRequest } from 'fastify'
import { z } from 'zod'
import { maskPii } from '../../shared/answer.ts'
import { fold } from '../../shared/normalize.ts'
import { newToken, sha } from './auth.ts'
import { col } from './db.ts'
import { AppError } from './errors.ts'
import { addFailure, failures, findVoter, toMe } from './lookup.ts'
import { wardPack } from './pack.ts'

const Lookup = z.object({
  name: z.string().trim().min(2).max(60),
  epic4: z.string().regex(/^\d{4}$/).optional(),
  relative: z.string().trim().min(2).max(60).optional(),
  age: z.number().int().min(18).max(120).optional(),
  device: z.string().min(8).max(64),
})
const Questions = z.object({
  items: z.array(z.object({ text: z.string().trim().min(2).max(300), lang: z.enum(['hi', 'hing', 'en']), intent: z.string().max(40), confidence: z.number().min(0).max(1), disliked: z.boolean() })).max(50),
})

async function user(req: FastifyRequest) {
  const t = req.headers.authorization?.replace(/^Bearer /, '')
  const u = t && (await col('app_users').findOneAndUpdate({ token: sha(t) }, { $set: { last_seen: Date.now() } }))
  if (!u) throw new AppError(401, 'login_again', 'Dobara login karein.')
  return u
}

export async function publicRoutes(app: FastifyInstance) {
  app.post('/lookup', async req => {
    const q = Lookup.parse(req.body)
    // Sirf galat koshishein ginte hain. IP ki seema dheeli hai: mobile network par kai log ek hi IP se aate hain.
    const limits: [string, number, number][] = [[`d:${q.device}`, 8, 15], [`ip:${req.ip}`, 40, 15], [`n:${fold(q.name)}`, 40, 60]]
    if (limits.some(([k, max]) => failures(k) >= max)) throw new AppError(429, 'too_many', 'Bahut baar galat koshish hui. Thodi der baad dobara karein.')
    const v = await findVoter(q)
    if (v === 'need_relative') return { status: 'need_relative' }
    if (!v) {
      for (const [k, , minutes] of limits) addFailure(k, minutes)
      throw new AppError(404, 'not_found', 'Is jaankari se koi voter nahi mila. Naam voter card jaisa likhein aur number dobara dekhein.')
    }
    if (!(await wardPack(v.me.ward))) throw new AppError(503, 'not_ready', 'App ka data abhi taiyaar ho raha hai. Thodi der baad try karein.')
    const token = newToken()
    const now = Date.now()
    await col('app_users').updateOne({ device: q.device, voter_key: v.key }, { $set: { token: sha(token), last_seen: now }, $setOnInsert: { ward: v.me.ward, created: now } }, { upsert: true })
    return { status: 'ok', token, me: v.me }
  })

  app.get('/sync', async req => {
    const u = await user(req)
    const { have } = z.object({ have: z.string().max(32).optional() }).parse(req.query)
    const [row, p] = await Promise.all([col('voters').findOne({ _id: u.voter_key }), wardPack(u.ward)])
    if (!p) throw new AppError(503, 'not_ready', 'Data abhi taiyaar ho raha hai.')
    // me: null = nayi list me yeh record nahi mila, app user ko batati hai
    return { me: row ? toMe(row) : null, version: p.version, pack: have === p.version ? null : p.pack }
  })

  /** App sirf woh sawal bhejti hai jo samajh nahi aaye ya jin par "jawab galat hai" dabaya gaya. Kisne pucha, yeh save nahi hota. */
  app.post('/questions', async req => {
    await user(req)
    const ops = Questions.parse(req.body).items.flatMap(i => {
      if (i.intent === 'other_person') return []
      const text = maskPii(i.text) // key bhi masked text se, warna voter ID wahan reh jata
      const key = fold(text)
      if (!key) return []
      return [{ updateOne: {
        filter: { key }, upsert: true,
        update: { $inc: { times: 1 }, $max: { disliked: Number(i.disliked) }, $setOnInsert: { text, lang: i.lang, guess: i.intent, confidence: i.confidence, status: 'new', created: Date.now() } },
      } }]
    })
    if (ops.length) await col('questions').bulkWrite(ops)
    return { ok: true }
  })

  app.delete('/me', async req => {
    await col('app_users').deleteOne({ _id: (await user(req))._id })
    return { ok: true }
  })
}
