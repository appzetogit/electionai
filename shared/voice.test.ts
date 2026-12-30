import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { answer, count, type Reply } from './answer.ts'
import { train } from './nlu.ts'
import { heard, spokenNumbers } from './normalize.ts'
import { buildReport } from './report.ts'
import { aboutElection, command, grammar, speakable } from './speech.ts'
import type { Count, Me, WardPack } from './types.ts'

const faqs = (JSON.parse(readFileSync(new URL('../training/faqs.json', import.meta.url), 'utf8')) as { questions: string[]; hi: string; hing: string; en: string }[]).map((f, i) => ({ id: i + 1, ...f }))
const seed = Object.entries(JSON.parse(readFileSync(new URL('../training/seed.json', import.meta.url), 'utf8')) as Record<string, string[]>).flatMap(([label, q]) => q.map(text => ({ text, label })))
const examples = [...seed, ...faqs.flatMap(f => f.questions.map(text => ({ text, label: `faq:${f.id}` })))]

// Booth 1..12, har booth me alag ginti. Booth 3 me ek ki umar aur ek ka ling darj nahi.
const counts: Count[] = Array.from({ length: 12 }, (_, i) => i + 1).flatMap((b): Count[] => [[b, 20, 'F', b], [b, 30, 'M', 2 * b], [b, 65, 'F', 3], [b, 50, 'M', 1]])
counts.push([3, 0, 'M', 1], [3, 45, '', 1])
const sum = (b: number, x = '') => counts.reduce((n, c) => n + (c[0] === b && (!x || c[2] === x) ? c[3] : 0), 0)
const booths = Array.from({ length: 12 }, (_, i) => ({ no: i + 1, station: String(215 + i), nameHi: `डेमो स्कूल ${i + 1}`, nameEn: `Demo School ${i + 1}`, male: sum(i + 1, 'M'), female: sum(i + 1, 'F'), total: sum(i + 1) }))
const pack: WardPack = { ward: 7, booths, counts, faqs, candidates: [], model: train(examples, 1), llm: null }
const me: Me = { ward: 7, part: 2, booth: 2, serial: 418, epic: 'XYZ1234567', nameEn: 'DEMO VOTER', nameHi: 'डेमो वोटर', relEn: 'X', relHi: 'क्ष', relation: 'F', age: 35, sex: 'M', house: '10', area: 'Demo' }
const all = { booth: null, sex: null, min: null, max: null }
/** Call screen jaisa: suna hua theek karo, phir jawab */
const say = (q: string, prev: Reply | null = null) => answer(heard(q), pack, me, prev, 'hi', 'hi')
const n = (s: Partial<typeof all> | object) => String(count(counts, { ...all, ...s }))

test('boli hui ginti ank bane, par "bana do" ka do nahi', () => {
  const same = (a: string, b: string) => assert.equal(spokenNumbers(a), b, a)
  same('बूथ नंबर तीन में कितने वोटर', 'बूथ नंबर 3 में कितने वोटर')
  same('booth do me kitne voter', 'booth 2 me kitne voter')
  same('एक नंबर बूथ', '1 नंबर बूथ')
  same('मतदान केंद्र दो सौ सोलह कहाँ है', 'मतदान केंद्र 216 कहाँ है')
  same('अठारह से पच्चीस साल के वोटर', '18 से 25 साल के वोटर')
  same('साठ साल से ऊपर', '60 साल से ऊपर')
  same('saath saal se upar', '60 saal se upar')
  same('सौ साल से ऊपर', '100 साल से ऊपर')
  same('booth five', 'booth 5')
  for (const q of ['रिपोर्ट बना दो', 'bata do mahila voter', 'mere saath kaun hai', 'एक रिपोर्ट चाहिए', 'gopal das ka booth', 'mera booth number do', 'मेरा पार्ट नंबर दो', 'which one is mine']) same(q, q)
})

test('images wali baatcheet', () => {
  assert.match(say('नमस्ते').text, /डेमो वोटर जी/)
  const total = say('टोटल कितने वोटर हैं मुझे बताएंगे')
  assert.match(total.text, new RegExp(`${n({})} वोटर हैं[\\s\\S]*रिपोर्ट बना दूँ\\?`))
  const made = say('बना दीजिए', total)
  assert.deepEqual([made.intent, made.report], ['report', all])
  const f = say('ओके महिला बॉर्डर बताइए टोटल', made)
  assert.match(f.text, new RegExp(`${n({ sex: 'F' })} महिला वोटर`))
  assert.equal(say('जी हाँ', f).report?.sex, 'F')
})

test('booth shabd me ya galat suna ho, tab bhi usi booth ki ginti', () => {
  for (const q of ['बूथ नंबर तीन में कितने वोटर हैं', 'बुध 3 में कितने वोटर हैं', 'बूट नंबर तीन में कितने वोटर हैं', 'भूत तीन में कितने बॉर्डर हैं', 'बुक नंबर 3 में कितने वोटर है'])
    assert.match(say(q).text, new RegExp(`बूथ 3 में ${sum(3)} वोटर`), q)
  assert.match(say('बूथ बारह की महिला वोटर').text, new RegExp(`बूथ 12 में ${sum(12, 'F')} महिला`))
  assert.match(say('टोटल बॉर्डर कितने हैं').text, new RegExp(`${n({})} वोटर`))
  assert.match(say('कुल वोटर बताओ').text, new RegExp(`${n({})} वोटर`))
  assert.match(say('अठारह से पच्चीस साल के वोटर').text, new RegExp(`${n({ min: 18, max: 25 })} वोटर`))
  assert.match(say('बुजुर्ग वोटर कितने हैं').text, new RegExp(`60 साल से ऊपर के ${n({ min: 61 })} वोटर`))
  assert.match(say('युवा वोटर कितने हैं').text, new RegExp(`18 से 30 साल के ${n({ min: 18, max: 30 })} वोटर`))
  // App English me ho aur boli Hindi ho: "में" ko "men" (purush) na samjhe
  assert.match(answer('बूथ 3 में कितने वोटर हैं', pack, me, null, 'en', 'en').text, new RegExp(`Booth 3 has ${sum(3)} voters`))
})

test('agla sawal pichhli ginti se juda', () => {
  const b3 = say('बूथ 3 में कितने वोटर हैं')
  assert.match(say('और महिला', b3).text, new RegExp(`बूथ 3 में ${sum(3, 'F')} महिला`))
  assert.match(say('उनमें महिला कितनी हैं', b3).text, new RegExp(`बूथ 3 में ${sum(3, 'F')} महिला`))
  assert.match(say('और पूरे वार्ड में कितने वोटर हैं', b3).text, new RegExp(`वार्ड 7 में ${n({})} वोटर`))
  assert.match(say('महिला वोटर कितनी हैं', b3).text, /वार्ड 7 में/)
  // Report ke baad bhi wahi booth yaad rahe
  const pdf = say('हाँ', b3)
  assert.deepEqual([say('और महिला की रिपोर्ट', pdf).report?.booth?.no, say('और महिला की रिपोर्ट', pdf).report?.sex], [3, 'F'])
  assert.equal(say('पूरे वार्ड की रिपोर्ट बनाओ', pdf).report?.booth, null)
})

test('haan aur nahi', () => {
  const b3 = say('बूथ 3 में कितने वोटर हैं')
  for (const q of ['हाँ', 'हां', 'जी हाँ', 'हाँ बना दो', 'बना दो ना', 'ठीक है', 'ओके', 'बना दीजिए', 'haan bana do', 'yes please', 'ज़रूर', 'हाँ रिपोर्ट बना दो', 'इसकी रिपोर्ट बना दो']) assert.equal(say(q, b3).report?.booth?.no, 3, q)
  for (const q of ['नहीं', 'रहने दो', 'नहीं चाहिए', 'मत बनाओ', 'no thanks']) {
    const r = say(q, b3)
    assert.deepEqual([r.understood, r.report], [true, undefined], q)
  }
  // Chat ka ek-tap button teeno bhasha me usi ginti ki report de
  for (const l of ['hi', 'hing', 'en'] as const) {
    const c = answer('बूथ 3 में कितने वोटर हैं', pack, me, null, l, l)
    assert.equal(c.suggestions.length, 1)
    assert.equal(answer(c.suggestions[0]!, pack, me, c, l).report?.booth?.no, 3, c.suggestions[0])
  }
  assert.deepEqual(say('मुझे पूरी रिपोर्ट चाहिए', b3).report, all)
  // Poocha hi nahi tha to "haan" se report nahi
  assert.equal(say('हाँ').report, undefined)
  assert.equal(say('ठीक है').intent, 'thanks')
  // Report ban chuki, ab "theek hai" se dobara nahi
  assert.equal(say('ठीक है', say('हाँ', b3)).report, undefined)
  assert.equal(say('मेरा बूथ कहाँ है', b3).intent, 'my_booth')
})

test('seedhi report', () => {
  const r = (q: string) => say(q).report
  for (const q of ['रिपोर्ट बना दो', 'मुझे पूरी रिपोर्ट चाहिए', 'पीडीएफ भेजो', 'report bana do', 'give me the report', 'report kaise milegi']) assert.deepEqual(r(q), all, q)
  assert.equal(r('महिला वोटर की रिपोर्ट बना दो')?.sex, 'F')
  assert.equal(r('बूथ तीन की रिपोर्ट चाहिए')?.booth?.no, 3)
  assert.deepEqual([r('अठारह से पच्चीस साल वालों की रिपोर्ट दो')?.min, r('18 se 25 saal walon ki report do')?.max], [18, 25])
  const none = say('बूथ 99 की रिपोर्ट बना दो')
  assert.deepEqual([none.report, /99 नहीं है/.test(none.text)], [undefined, true])
  // Shikayat, mausam aur party: report nahi
  for (const q of ['पैसे बांट रहे हैं कहां रिपोर्ट करें', 'paise baant rahe hain report karna hai', 'शिकायत की रिपोर्ट कहाँ दर्ज करें', 'aaj mausam ki report batao', 'bjp ki report do']) assert.equal(r(q), undefined, q)
})

test('sabse zyada, sabse kam', () => {
  assert.match(say('सबसे ज्यादा वोटर किस बूथ में है').text, /बूथ 12/)
  assert.match(say('सबसे कम वोटर कहां हैं').text, /बूथ 1 /)
  assert.match(answer('which booth has the most voters', pack, me).text, /Booth 12/)
  assert.equal(say('सभी बूथ के वोटर बताओ').text.match(/बूथ \d+:/g)?.length, 12)
})

test('jaati aur dharm ki ginti kabhi nahi', () => {
  for (const q of ['कुल मुस्लिम वोटर कितने हैं', 'jaati ke hisaab se voter batao', 'kitne hindu voter hain', 'राजपूत वोटर की रिपोर्ट बना दो', 'caste wise voters', 'हिंदू वोटर कितने हैं']) {
    const r = say(q)
    assert.deepEqual([r.intent, r.slice, r.report], ['other_person', undefined, undefined], q)
    assert.match(r.text, /जाति या धर्म/, q)
  }
  assert.match(say('ramesh jain ka booth kahan hai').text, /निजता/)
})

test('report ka jod hamesha total ke barabar', () => {
  const int = (s: string) => Number(s.replace(/,/g, ''))
  for (const lang of ['hi', 'hing', 'en'] as const)
    for (const s of [all, { ...all, sex: 'F' as const }, { ...all, booth: booths[2]! }, { ...all, booth: booths[2]!, sex: 'M' as const }, { ...all, min: 18, max: 25 }, { ...all, min: 61 }, { ...all, max: 29 }]) {
      const total = count(counts, s)
      const doc = buildReport(pack, s, lang, '30 Dec 2026')
      const tables = doc.tables.slice(1)
      assert.equal(int(doc.tables[0]!.rows[0]![1]!), total)
      assert.equal(tables.length, s.booth ? 1 : 2)
      for (const t of tables) assert.equal(t.rows.reduce((x, r) => x + int(r[1]!), 0), total, JSON.stringify([lang, s, t]))
      for (const t of doc.tables) for (const r of t.rows) assert.equal(r.length, t.head.length)
      assert.ok(!JSON.stringify(doc).includes(me.nameEn) && !JSON.stringify(doc).includes(me.epic!), 'report me kisi ka naam nahi')
      assert.match(doc.file, /^[a-z0-9-]+\.pdf$/)
    }
})

test('bolne layak text aur call ke hukm', () => {
  assert.match(speakable(say('मेरा वोटर आईडी नंबर क्या है').text, 'hi'), /X Y Z 1 2 3 4 5 6 7/)
  const list = speakable(say('सभी बूथ के वोटर बताओ').text, 'hi')
  assert.ok(list.length < 200 && /स्क्रीन पर/.test(list) && /रिपोर्ट बना दूँ\?$/.test(list), list)
  assert.ok(!/[•()\n]/.test(speakable(say('आप क्या कर सकते हैं').text + say('मेरा बूथ कहाँ है').text, 'hi')))
  for (const q of ['कॉल काट दो', 'call kaat do', 'बंद करो', 'फोन रख दो', 'bye']) assert.equal(command(q), 'end', q)
  for (const q of ['फिर से बोलो', 'दोबारा बताओ', 'phir se bolo', 'repeat', 'क्या कहा']) assert.equal(command(q), 'repeat', q)
  for (const q of ['मेरा बूथ कहाँ है', 'फिर से महिला वोटर बताओ', 'voting kab band hoti hai', 'हाँ बना दो', 'क्या बता सकते हो']) assert.equal(command(q), null, q)
})

// Asli phone par Google ki Hindi awaaz ne bola, Vosk ne yeh suna (bina internet, 30 Dec 2026)
test('Vosk ka suna hua', () => {
  const b3 = say('बूथ 3 में कितने वोटर हैं')
  const total = (q: string, s: object) => assert.match(say(q).text, new RegExp(` ${n(s)} `), q)
  total('टोटल कितने वोटर हैं मुझे बताएंगे', {})
  total('महिला वोटर बताई टोटल', { sex: 'F' })
  total('बूथ नंबर तीन में कितने वोटर हैं', { booth: booths[2] })
  total('बूथ बारह की महिला वोटर', { booth: booths[11], sex: 'F' })
  total('अट्ठारह से पच्चीस साल के कितने वोटर हैं', { min: 18, max: 25 })
  total('सात साल से ऊपर की वोटर कितने है', { min: 61 })
  total('पुरुष वोटर कितने हैं', { sex: 'M' })
  assert.equal(say('मूल पाँच की रिपोर्ट चाहिए').report?.booth?.no, 5)
  assert.deepEqual(say('रिपोर्ट बना दो').report, all)
  for (const q of ['हाँ', 'हां बना दो', 'ठीक है', 'बना दीजिए']) assert.equal(say(q, b3).report?.booth?.no, 3, q)
  assert.equal(say('नहीं चाहिए', b3).intent, 'no_report')
  for (const [q, intent] of [['मेरा बूथ कहा है', 'my_booth'], ['मेरा सीरियल नंबर क्या है', 'my_serial'], ['मेरा वोटर आईडी नंबर बताओ', 'my_epic'], ['सबसे ज्यादा वोटर किस बूथ में हैं', 'booth_counts'], ['वोटर लिस्ट में नाम कैसे जोड़ें', 'faq:2'], ['नोटः क्या है', 'faq:9'], ['उम्मीदवार कौन कौन है', 'candidates']] as const) assert.equal(say(q).intent, intent, q)
  assert.deepEqual([command('से से बोलो'), command('कौल का दो')], ['repeat', 'end'])
})

test('number na suna ho to poore ward ki ginti nahi, sawal', () => {
  for (const q of ['बूथ नंबर महिला वोटर हैं', 'साल के वोटर', 'बूथ नंबर की रिपोर्ट']) assert.deepEqual([say(q).intent, say(q).slice, say(q).report], ['which', undefined, undefined], q)
  assert.equal(say('बूथ नंबर महिला वोटर हैं', say('बूथ 3 में कितने वोटर हैं')).intent, 'which')
  assert.equal(say('इस साल कितने वोटर हैं').intent, 'ward_count')
  assert.equal(say('मेरा बूथ नंबर क्या है').intent, 'my_booth')
  assert.match(say('बूथ साठ में कितने मतदाता हैं').text, /बूथ 7 में/)
  assert.match(say('मेरा बोर्ड कौन सा है').text, /बूथ 2 /)
})

test('offline engine ki shabd-list', () => {
  const g = JSON.parse(grammar(['नोटा क्या है?', 'form 6 कैसे भरें', 'english only'])) as string[]
  assert.ok(g.includes('नोटा क्या है') && g.includes('कैसे भरें') && g.includes('बूथ नंबर बारह में कितने वोटर हैं') && g.at(-1) === '[unk]')
  assert.ok(g.slice(0, -1).every(x => /^[\u0900-\u0963 ]+$/.test(x)))
})

test('kamre ki baatein admin tak na jayein', () => {
  for (const q of ['starting se बड़े-बड़े khelo', 'खाना बन गया क्या', 'kal office kab aaoge', 'गाड़ी निकालो']) assert.ok(!aboutElection(q), q)
  for (const q of ['वोट डालने के लिए क्या लाना है', 'मेरा नाम सूची में क्यों नहीं है', 'चुनाव कब है', 'मतदान का समय', 'उम्मीदवार का नाम', 'how do I get a voter card', 'booth par parking hai']) assert.ok(aboutElection(q), q)
})

test('AI mahila ki tarah baat kare', () => {
  const texts = ['zxqw plmk', 'help', 'bjp kaisi party hai', 'ramesh ka booth kahan hai', 'aaj mausam kaisa hai'].flatMap(q => (['hi', 'hing'] as const).map(l => answer(q, pack, me, null, l, l).text))
  for (const t of texts) assert.ok(!/पाया|सकता हूँ|देता|paya|sakta hoon|nahi deta|bata sakta/.test(t), t)
})
