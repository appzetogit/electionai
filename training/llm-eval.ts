// LLM ko PC par 60 sawalon se jaancho, phone wale hi prompt aur suraksha ke saath.
//   node training/llm-eval.ts <llama-server.exe> <model.gguf>
import { spawn } from 'node:child_process'
import { answer, llmGrammar, llmPick } from '../shared/answer.ts'
import { predict, train } from '../shared/nlu.ts'
import type { Me, WardPack } from '../shared/types.ts'
import { readFileSync } from 'node:fs'

const read = (f: string) => JSON.parse(readFileSync(new URL(f, import.meta.url), 'utf8'))
const faqs = (read('./faqs.json') as WardPack['faqs']).filter(f => !f.hi.includes('___')).map((f, i) => ({ ...f, id: i + 1 }))
const seed = Object.entries(read('./seed.json') as Record<string, string[]>).flatMap(([label, q]) => q.map(text => ({ text, label })))
const model = train([...seed, ...faqs.flatMap(f => f.questions.map(text => ({ text, label: `faq:${f.id}` })))], 1)
// Banawati ward: asli data kahin nahi
const me: Me = { ward: 7, part: 2, booth: 2, serial: 418, epic: 'XYZ0000000', nameEn: 'DEMO VOTER', nameHi: 'डेमो वोटर', relEn: 'DEMO PITA', relHi: 'डेमो पिता', relation: 'F', age: 35, sex: 'M', house: '10', area: 'Demo Colony' }
const booths = [1, 2, 3].map(no => ({ no, station: String(300 + no), nameHi: `डेमो स्कूल कमरा ${no}`, nameEn: `Demo School Room ${no}`, male: 510, female: 490, total: 1000 }))
const pack: WardPack = { ward: 7, booths, counts: [[1, 30, 'M', 510], [1, 30, 'F', 490], [2, 40, 'M', 510], [2, 40, 'F', 490], [3, 60, 'M', 510], [3, 60, 'F', 490]], faqs, candidates: [], model, llm: null }

// [sawal, jawab me inme se kuch hona chahiye]. null = app ko iska jawab nahi pata, chup rehna hi sahi hai.
const Q: [string, RegExp | null][] = [
  ['bhai vote dalne jau to saath me kya leke jau', /id|card|aadhaar|aadhar|पहचान|कार्ड/i], ['mera wala room kaunsa h voting ka', /302/], ['kya bina card ke entry milegi', /id|aadhaar|aadhar|photo|haan|ha/i],
  ['meri line me number kitna hai list wala', /418/], ['agar koi bhi neta pasand na aaye to', /nota/i], ['papa chal nahi sakte unke liye kuch intezaam hai', /wheel|ramp|sahay|prathmik/i],
  ['andar phone leke ja sakta hu kya', /nahi|mana|not/i], ['mera naam ka spelling galat chhapa hai', /form 8|फॉर्म 8/i], ['dukan wale ne 500 rupaye diye vote ke liye', /cvigil|1950|apradh|shikayat/i],
  ['maine ghar badal liya ab kya karna padega', /form 8/i], ['card kahi gir gaya mera', /form 8|id/i], ['total log kitne hai apne ilake me', /3,?000/],
  ['mai agle mahine 18 ka hounga', /18/], ['wo machine kaise chalani hai', /button|बटन/i], ['kisi ne pehle hi mere naam se daal diya', /tender|adhikari/i],
  ['list se mera naam gayab hai', /naam na ho/i], ['naya naam likhwana hai beti ka', /form 6/i], ['koi number hai jisse baat kar sake', /1950/], ['ladies kitni hai yaha', /1,?470/], ['dadaji guzar gaye unka naam hatwana hai', /form 7/i],
  ['वोट डालने जाऊँ तो साथ क्या लेकर जाऊँ', /पहचान|कार्ड|आधार/], ['मेरा कमरा कौन सा है', /302/], ['अंदर फोन ले जा सकता हूँ क्या', /मना|नहीं/], ['कोई भी नेता पसंद न आए तो', /नोटा|NOTA/i],
  ['मेरे नाम की स्पेलिंग गलत छपी है', /फॉर्म 8|Form 8/i], ['दादाजी गुजर गए उनका नाम हटवाना है', /फॉर्म 7|Form 7/i], ['बेटी का नया नाम लिखवाना है', /फॉर्म 6|Form 6/i], ['कोई नंबर है जिससे बात कर सकें', /1950|१९५०/],
  ['लिस्ट में मेरा कौन सा नंबर है', /418|४१८/], ['किसी ने वोट के लिए पैसे दिए', /cVIGIL|1950|अपराध|शिकायत/i], ['कार्ड कहीं गिर गया मेरा', /फॉर्म 8|पहचान/], ['वो मशीन कैसे चलानी है', /बटन/],
  ['पापा चल नहीं सकते उनके लिए क्या इंतजाम है', /व्हील|रैंप|सहायक|प्राथमिकता/], ['लिस्ट से मेरा नाम गायब है', /नाम न हो/], ['हमारे इलाके में कुल कितने लोग हैं', /3,?000|३/], ['मैंने घर बदल लिया अब क्या करूँ', /फॉर्म 8|बीएलओ/],
  ['औरतें कितनी हैं यहाँ', /1,?470/], ['किसी ने पहले ही मेरे नाम से डाल दिया', /टेंडर|अधिकारी/], ['क्या 17 साल वाला वोट दे सकता है', /18|नहीं/], ['बिना कार्ड के एंट्री मिलेगी क्या', /पहचान|आधार|हाँ|हां/],
  ['what should i bring along on polling day', /id|card/i], ['which room do i go to', /302/], ['can i carry my mobile inside', /not|no/i], ['i dont like anyone standing', /nota/i],
  ['spelling of my name is printed wrong', /form 8/i], ['grandfather passed away, his name is still there', /form 7/i], ['my daughter turned 18, get her enrolled', /form 6/i], ['a phone number i can call', /1950/],
  ['what is my line number in the roll', /418/], ['someone offered cash for my vote', /cvigil|1950|offence/i], ['i dropped my card somewhere', /form 8|id/i], ['how does that machine work', /button/i],
  ['my father cannot walk, any arrangement', /wheel|ramp|companion|priority/i], ['my name vanished from the roll', /not in the list you cannot/i], ['how many people in our area', /3,?000/], ['i shifted my house, now what', /form 8|blo/i],
  ['mere area ka parshad kab badlega', null], ['पिछले चुनाव में कौन जीता था', null], ['how much does a candidate spend', null], ['booth par parking hai kya', null],
]

const smallOk = (q: string, want: RegExp | null) => {
  const a = answer(q, pack, me)
  return { a, ok: want ? a.understood && want.test(a.text) : !a.understood }
}
const [exe, gguf] = process.argv.slice(2)
if (!exe || !gguf) {
  // Bina LLM: sirf chhota model
  // Threshold ka asar: aasaan (eval.json) aur mushkil (upar ke 60) dono par
  const easy = Object.entries(read('./eval.json') as Record<string, string[]>).flatMap(([label, qs]) => qs.map(q => ({ label, p: predict(model, q) })))
  const hard = Q.map(([q, want]) => ({ p: predict(model, q), ok: smallOk(q, want).ok }))
  console.table([0.45, 0.5, 0.55, 0.6, 0.65, 0.7, 0.75, 0.8].map(t => {
    const e = easy.filter(x => x.p.confidence >= t), h = hard.filter(x => x.p.confidence >= t)
    return { threshold: t, 'aasaan sahi': e.filter(x => x.p.label === x.label).length, 'aasaan galat': e.filter(x => x.p.label !== x.label).length, 'aasaan chup': easy.length - e.length, 'mushkil galat': h.filter(x => !x.ok).length, 'mushkil chup': hard.length - h.length }
  }))
  let ok = 0, silent = 0, chip = 0
  for (const [q, want] of Q) {
    const r = smallOk(q, want)
    if (r.ok) ok++
    else if (!r.a.understood) {
      silent++
      if (want && r.a.suggestions.slice(0, 3).some(x => want.test(answer(x, pack, me).text))) chip++
    }
    if (!r.ok) console.log(`${r.a.understood ? 'GALAT ' : 'CHUP  '} ${q} -> ${r.a.intent.startsWith('faq:') ? faqs[Number(r.a.intent.slice(4)) - 1]!.questions[0] : r.a.intent} ${r.a.confidence.toFixed(2)}`)
  }
  console.log(`Chhota model: ${ok}/${Q.length} sahi, ${silent} par "samajh nahi aaya" (unme se ${chip} me sahi jawab sujhav me tha), ${Q.length - ok - silent} galat`)
  process.exit(0)
}
const port = 8123
const server = spawn(exe, ['-m', gguf, '--port', String(port), '--host', '127.0.0.1', '-c', '2048', '-t', '3', '-np', '1', '--jinja', '--reasoning-budget', '0'], { stdio: 'ignore' })
try {
  let up = false
  for (let i = 0; i < 360 && !up; i++) up = await new Promise(r => setTimeout(() => fetch(`http://127.0.0.1:${port}/health`).then(x => r(x.ok), () => r(false)), 500))
  if (!up) throw new Error('llama-server shuru nahi hua')
  // [sahi, galat, chup]
  const small = [0, 0, 0], app = [0, 0, 0]
  let ms = 0, calls = 0
  for (const [q, want] of Q) {
    const r = smallOk(q, want)
    const was = r.a.understood ? (r.ok ? 0 : 1) : want ? 2 : 0
    small[was]!++
    if (r.a.understood) { app[was]!++; continue } // LLM sirf tab bulaya jata hai jab chhota model na samjhe
    const x = (await fetch(`http://127.0.0.1:${port}/v1/chat/completions`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({
      messages: [{ role: 'system', content: llmPick(r.a.suggestions) }, { role: 'user', content: q }], temperature: 0, max_tokens: 1, grammar: llmGrammar(r.a.suggestions), chat_template_kwargs: { enable_thinking: false } }) }).then(x => x.json())) as { choices: { message: { content: string } }[]; timings: { prompt_ms: number; predicted_ms: number } }
    const picked = r.a.suggestions[Number(x.choices[0]!.message.content) - 1]
    const now = picked ? (want?.test(answer(picked, pack, me).text) ? 0 : 1) : want ? 2 : 0
    app[now]!++
    calls++
    ms += x.timings.prompt_ms + x.timings.predicted_ms
    if (process.argv.includes('-v')) console.log(`${['OK   ', 'GALAT', 'CHUP '][now]} ${q} -> ${picked ?? '(koi nahi)'}`)
  }
  const row = ([sahi, galat, chup]: number[]) => ({ sahi, galat, chup })
  console.table({ 'sirf chhota model': row(small), 'LLM ke saath': row(app) })
  console.log(`LLM ${calls} baar bulaya, har baar ${Math.round(ms / calls)} ms (is PC par)`)
} finally {
  server.kill()
}
