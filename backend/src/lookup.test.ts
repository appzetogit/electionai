import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { after, test } from 'node:test'
import { stop } from './test-db.ts'

after(stop)
const xlsx = resolve(import.meta.dirname, '../../Ward_33(1).xlsx')
const { applyRows, parseExcel } = await import('./excel.ts')
const { col } = await import('./db.ts')
type Doc = import('./db.ts').Doc
const { findVoter } = await import('./lookup.ts')

test('asli list: login hamesha sahi aadmi deta hai', { skip: !existsSync(xlsx) && 'Excel file nahi hai' }, async () => {
  await applyRows((await parseExcel(readFileSync(xlsx))).rows)

  const noEpic = await col('voters').find({ epic: null }).toArray()
  let ok = 0
  for (const n of noEpic) {
    const r = await findVoter({ name: n.name_en, relative: n.rel_en, age: n.age ?? undefined })
    if (r === 'need_relative' || !r) continue
    assert.equal(r.key, n._id, 'galat aadmi mila')
    ok++
  }
  console.log(`bina EPIC: ${ok}/${noEpic.length}`)
  assert.ok(ok >= noEpic.length - 5)

  // Poori list, sirf sample nahi
  let need = 0, fail = 0
  const withEpic = await col('voters').find({ epic4: { $ne: null } }).toArray()
  const check = async (v: Doc) => {
    let r = await findVoter({ name: v.name_en, epic4: v.epic4 })
    if (r === 'need_relative') { need++; r = await findVoter({ name: v.name_en, epic4: v.epic4, relative: v.rel_en }) }
    if (!r || r === 'need_relative') fail++
    else assert.equal(r.key, v._id, 'galat aadmi mila')
  }
  for (let i = 0; i < withEpic.length; i += 50) await Promise.all(withEpic.slice(i, i + 50).map(check))
  console.log(`EPIC: ${withEpic.length - fail}/${withEpic.length}, ${need} se pita/pati ka naam maanga`)
  assert.ok(fail <= 5)

  // Do ward me ek hi naam aur wahi 4 ank: andaza nahi, pita/pati ka naam maango
  const [a, b] = [33, 34].map(ward => ({ ...withEpic[0]!, _id: `demo-${ward}`, ward, epic4: 'demo', name_en: 'DEMO VOTER', name_hi: 'डेमो वोटर' }))
  await col('voters').insertMany([{ ...a!, rel_en: 'RAMESH', rel_hi: 'रमेश' }, { ...b!, rel_en: 'SURESH', rel_hi: 'सुरेश' }])
  assert.equal(await findVoter({ name: 'demo voter', epic4: 'demo' }), 'need_relative')
  const r = await findVoter({ name: 'demo voter', epic4: 'demo', relative: 'suresh' })
  assert.ok(r && r !== 'need_relative' && r.me.ward === 34)
})
