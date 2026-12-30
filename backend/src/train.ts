import { readFileSync } from 'node:fs'
import { INTENTS } from '../../shared/answer.ts'
import { accuracy, train, type Example } from '../../shared/nlu.ts'
import { client, col, nextId, tx } from './db.ts'
import { activeModel, faqRows } from './pack.ts'

// Alag process me chalta hai (trainer.ts se), taaki training ke waqt server na ruke.

export const MIN_ACCURACY = 0.85
export const TOLERANCE = 0.045 // 91 me se 4 sawal. Ek naya FAQ jodne par bhi 2-3 sawal ka farq aata hai, woh girawat nahi

const file = (name: string): Example[] =>
  Object.entries(JSON.parse(readFileSync(new URL(`../../training/${name}.json`, import.meta.url), 'utf8')) as Record<string, string[]>)
    .flatMap(([label, qs]) => qs.map(text => ({ text, label })))

/**
 * Admin ka likha aur sikhaya hua har sawal training me jata hai, warna sikhane par bhi AI wahi galti karta.
 * Jaanch sirf eval.json par: woh sawal training me kabhi nahi aate.
 */
export async function dataset(): Promise<{ training: Example[]; test: Example[] }> {
  const labels = new Set(Object.keys(INTENTS))
  const extra: Example[] = []
  for (const f of await faqRows(true)) {
    labels.add(`faq:${f.id}`)
    for (const text of f.questions) extra.push({ text, label: `faq:${f.id}` })
  }
  for (const e of await col('examples').find().sort({ _id: 1 }).toArray()) if (labels.has(e.label)) extra.push({ text: String(e._id), label: e.label })

  // Excel se aaye booth ke naam: "noorani madarsa kahan hai" -> booth_info
  const places = new Set((await col('booths').find().sort({ ward: 1, no: 1 }).limit(300).toArray()).flatMap(b => [b.name_hi, b.name_en ?? ''])
    .map(n => n.replace(/[(,].*$/, '').trim()).filter(Boolean))
  const booths = [...places].slice(0, 60).flatMap((n, i) => [{ text: i % 2 ? `${n} kahan hai` : `${n} कहाँ है`, label: 'booth_info' }])

  return {
    training: [...file('seed'), ...booths, ...extra],
    test: file('eval'),
  }
}

export async function trainAndPublish(reason: string, data?: Awaited<ReturnType<typeof dataset>>) {
  data ??= await dataset()
  const id = await nextId('models')
  const model = train(data.training, id)
  const now = accuracy(model, data.test)
  const old = await activeModel()
  const before = old ? accuracy(old, data.test).accuracy : null
  const good = now.accuracy >= MIN_ACCURACY && (before == null || now.accuracy >= before - TOLERANCE)
  const row = { _id: id, status: good ? 'active' : 'rejected', accuracy: now.accuracy, old_accuracy: before, examples: data.training.length, tested: data.test.length, wrong: now.wrong, reason, model, created: Date.now() }
  await tx(async session => {
    if (good) await col('models').updateMany({ status: 'active' }, { $set: { status: 'old' } }, { session })
    await col('models').insertOne(row, { session })
  })
  await col('models').deleteMany({ status: { $ne: 'active' }, _id: { $lte: id - 20 } })
  return { id, published: good, accuracy: now.accuracy, before }
}

if (import.meta.main) {
  console.log(JSON.stringify(await trainAndPublish(process.argv[2] ?? 'manual')))
  await client.close()
}
