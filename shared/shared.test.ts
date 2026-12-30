import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { answer, count, slots } from './answer.ts'
import { accuracy, predict, train, type Example } from './nlu.ts'
import { detectLang, fold, sameName } from './normalize.ts'
import type { Me, WardPack } from './types.ts'

const load = (f: string): Example[] =>
  Object.entries(JSON.parse(readFileSync(new URL(`../training/${f}.json`, import.meta.url), 'utf8')) as Record<string, string[]>).flatMap(([label, q]) => q.map(text => ({ text, label })))

test('naam: alag spelling aur Hindi ek hi maane jayein', () => {
  assert.equal(fold('RAPHIK'), fold('रफ़ीक'))
  assert.equal(fold('RAFEEQ'), fold('RAPHIK'))
  assert.equal(fold('मेरा बूथ'), 'mera buth')
  assert.ok(sameName('firdosh bano', 'FIRDOSH BANO K', 'फिरदोश बानो क'))
  assert.ok(sameName('फिरदोश बानो', 'FIRDOSH BANO K', 'फिरदोश बानो क'))
  assert.ok(sameName('Mohammed Rafiq', 'MOHAMMAD RAPHIK', 'मोहम्मद रफ़ीक'))
  assert.ok(sameName('shabnam', 'SHABNAM', 'शबनम'))
  for (const t of ['Abdul Razzak', 'a rajjak', 'Razzak', 'अब्दुल रज्जाक']) assert.ok(sameName(t, 'A RAJJAK', 'अ° रज्जाक'), t)
  assert.ok(sameName('Mohd Salim', 'MOHAMMAD SALEEM', 'मोहम्मद सलीम'))
  assert.ok(!sameName('Abdul Karim', 'A RAJJAK', 'अ° रज्जाक'))
  assert.ok(!sameName('madhu', 'MOHAMMAD', 'मोहम्मद'))
  assert.ok(!sameName('ramesh', 'SHABNAM', 'शबनम'))
  assert.ok(!sameName('a', 'ABDUL', 'अब्दुल'))
  assert.ok(!sameName('', 'ABDUL', 'अब्दुल'))
})

test('bhasha', () => {
  assert.equal(detectLang('मेरा बूथ'), 'hi')
  assert.equal(detectLang('mera booth kaha hai'), 'hing')
  assert.equal(detectLang('where is my booth'), 'en')
  for (const q of ['kisko vote du', 'nota kya hai', 'voter list me naam kaise jode']) assert.equal(detectLang(q, 'en'), 'hing', q)
  assert.equal(detectLang('booth 5', 'en'), 'en')
  assert.equal(detectLang('booth 5', 'hi'), 'hi')
})

const booths = [
  { no: 1, station: '216', nameHi: 'नुरानी मदरसा', nameEn: 'Noorani Madarsa', male: 2, female: 3, total: 5 },
  { no: 3, station: '226', nameHi: 'पटवार भवन', nameEn: null, male: 1, female: 1, total: 2 },
]
const me: Me = { ward: 33, part: 3, booth: 3, serial: 77, epic: 'ABC1234567', nameEn: 'TEST', nameHi: 'टेस्ट', relEn: 'X', relHi: 'क्ष', relation: 'F', age: 40, sex: 'M', house: '9', area: 'बस्ती' }

test('booth, umar aur ling pakadna', () => {
  assert.equal(slots('booth 3 me kitne voter', 'hing', booths).booth?.no, 3)
  assert.equal(slots('मतदान केंद्र 216 कहाँ है', 'hi', booths).booth?.no, 1)
  assert.equal(slots('booth 99', 'hing', booths).booth, null)
  const a = slots('18 से 25 साल की महिला', 'hi', booths)
  assert.deepEqual([a.min, a.max, a.sex], [18, 25, 'F'])
  assert.equal(slots('60 saal se upar', 'hing', booths).min, 61)
  assert.equal(slots('voters under 30 ', 'en', booths).max, 29)
  assert.equal(count([[1, 20, 'F', 2], [3, 20, 'M', 1], [3, 0, 'M', 1]], { booth: null, sex: null, min: null, max: 25 }), 3)
})

test('model: na dekhe hue sawalon par bhi sahi', () => {
  const t = performance.now()
  const model = train(load('seed'), 1)
  const r = accuracy(model, load('eval'))
  console.log(`train ${((performance.now() - t) / 1000).toFixed(1)}s, accuracy ${(r.accuracy * 100).toFixed(1)}%, size ${(JSON.stringify(model).length / 1024).toFixed(0)}KB`)
  for (const w of r.wrong) console.log(`  "${w.text}" ${w.label} -> ${w.got} ${predict(model, w.text).confidence.toFixed(2)}`)
  assert.ok(r.accuracy >= 0.9, 'accuracy 90% se kam')

  const pack: WardPack = { ward: 33, booths, counts: [[1, 20, 'F', 3], [1, 30, 'M', 2], [3, 40, 'M', 1], [3, 70, 'F', 1]], faqs: [], candidates: [], model, llm: null }
  const ask = (q: string, prev?: string) => answer(q, pack, me, prev ? { intent: prev } : null)
  assert.equal(answer('hello', pack, me, null, 'en').lang, 'en') // app English me ho to swagat bhi
  const b = ask('mera booth kaha h')
  assert.match(b.text, /Booth 3 \(matdan kendra 226\)/)
  assert.match(b.text, /77/)
  assert.match(ask('मेरा सीरियल नंबर क्या है').text, /77/)
  assert.match(ask('how many women voters').text, /Ward 33 has 4 women voters/)
  assert.match(ask('aur purush?', 'ward_count').text, /3 purush/)
  assert.match(ask('booth 99 kahan hai').text, /nahi hai/)
  assert.equal(ask('bjp kaisi party hai').intent, 'political')
  assert.equal(ask('ramesh ka booth kahan hai').intent, 'other_person')
  assert.equal(ask('zxqw plmk').understood, false)
})
