import { createHash } from 'node:crypto'
import type { Booth, Candidate, Count, Faq, Model, WardPack } from '../../shared/types.ts'
import { col, out } from './db.ts'

export const activeModel = async (): Promise<Model | null> => (await col('models').findOne({ status: 'active' }, { projection: { model: 1 } }))?.model ?? null

export const faqRows = async (onlyPublished: boolean) =>
  (await col('faqs').find(onlyPublished ? { published: true } : {}).sort({ _id: 1 }).toArray()).map(out) as (Faq & { published: boolean })[]

export async function boothRows(ward?: number): Promise<(Booth & { ward: number })[]> {
  const where = ward == null ? {} : { ward }
  const sex = (s: string) => ({ $sum: { $cond: [{ $eq: ['$sex', s] }, 1, 0] } })
  const [booths, counts] = await Promise.all([
    col('booths').find(where).sort({ ward: 1, no: 1 }).toArray(),
    col('voters').aggregate([{ $match: where }, { $group: { _id: { w: '$ward', b: '$booth' }, total: { $sum: 1 }, male: sex('M'), female: sex('F') } }]).toArray(),
  ])
  const by = new Map(counts.map(c => [`${c._id.w}:${c._id.b}`, c]))
  return booths.map(b => {
    const c = by.get(String(b._id))
    return { ward: b.ward, no: b.no, station: b.station, nameHi: b.name_hi, nameEn: b.name_en, total: c?.total ?? 0, male: c?.male ?? 0, female: c?.female ?? 0 }
  })
}

type Built = { version: string; pack: WardPack } | null
// ponytail: cache isi process ki memory me. Ek se zyada server chalein to bump() sab tak pahunchana hoga.
let cache = new Map<number, Promise<Built>>()
/** Admin ne kuch bhi badla to yeh bulao, agli sync par naya package banega. */
export const bump = () => void (cache = new Map())

export function wardPack(ward: number): Promise<Built> {
  const mine = cache // bante waqt bump() ho jaye to purana package naye cache me na jaye
  let p = mine.get(ward)
  if (!p) {
    p = build(ward)
    mine.set(ward, p)
    p.catch(() => mine.delete(ward))
  }
  return p
}

async function build(ward: number): Promise<Built> {
  const [model, llm, booths, counts, faqs, candidates] = await Promise.all([
    activeModel(),
    col('settings').findOne({ _id: 'llm' }),
    boothRows(ward),
    // $sort zaroori hai: kram badla to version badlega aur phone bekaar me dobara download karega
    col('voters').aggregate([
      { $match: { ward } }, { $group: { _id: { b: '$booth', a: { $ifNull: ['$age', 0] }, s: { $ifNull: ['$sex', ''] } }, n: { $sum: 1 } } }, { $sort: { _id: 1 } },
    ]).toArray(),
    faqRows(true),
    col('candidates').find({ ward }).sort({ name: 1, _id: 1 }).toArray(),
  ])
  if (!model) return null
  const pack: WardPack = {
    ward,
    booths: booths.map(({ ward: _, ...b }) => b),
    counts: counts.map((r): Count => [r._id.b, r._id.a, r._id.s, r.n]),
    faqs: faqs.map(({ id, questions, hi, hing, en }) => ({ id, questions, hi, hing, en })),
    candidates: candidates.map(({ name, party, symbol, about }): Candidate => ({ name, party, symbol, about })),
    model,
    llm: llm?.value ?? null,
  }
  return { version: createHash('sha256').update(JSON.stringify(pack)).digest('hex').slice(0, 16), pack }
}
