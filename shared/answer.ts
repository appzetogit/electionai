import { detectLang, fold } from './normalize.ts'
import { predict } from './nlu.ts'
import type { Booth, Count, Faq, Lang, Me, WardPack } from './types.ts'

export const MIN_CONFIDENCE = 0.55

/** Intent aur admin panel me dikhne wala naam. */
export const INTENTS: Record<string, string> = {
  greeting: 'Namaste / hello',
  thanks: 'Dhanyavaad',
  help: 'Tum kya kar sakte ho',
  about_app: 'App ke baare me',
  my_booth: 'Mera booth kahan hai',
  my_serial: 'Mera serial / part number',
  my_epic: 'Mera voter ID (EPIC) number',
  my_details: 'Meri poori details',
  my_address: 'Mera pata / ghar number',
  booth_info: 'Kisi booth ki jaankari',
  booth_list: 'Saare booths ki list',
  ward_count: 'Kitne voters (mahila/purush/umar/booth)',
  booth_counts: 'Booth-wise ginti',
  candidates: 'Ummeedwar kaun hain',
  political: 'Kisko vote dein / party ki raay',
  other_person: 'Kisi aur vyakti ki details',
  out_of_scope: 'Election se bahar ka sawal',
}

export interface Reply {
  text: string
  lang: Lang
  intent: string
  confidence: number
  /** false: model ko samajh nahi aaya. LLM ho to use suggestions me se chunne dein, warna yahi text dikhayein. */
  understood: boolean
  /** Zyada se zyada 6, sabse sambhav pehle. Screen par pehle 3 dikhayein. */
  suggestions: string[]
}

export interface Slots {
  booth: Booth | null
  boothAsked: number | null
  sex: 'M' | 'F' | null
  min: number | null
  max: number | null
}

export function slots(text: string, lang: Lang, booths: Booth[]): Slots {
  let t = ` ${fold(text)} `
  const s: Slots = { booth: null, boothAsked: null, sex: null, min: null, max: null }
  const b =
    t.match(/ (?:buth|both|but|kendra?|station|bhag|part) (?:number |nambar |nanbar |no |num |sankhya )?(\d{1,3}) /) ??
    t.match(/ (\d{1,3}) (?:number |nambar |nanbar |no |num )?(?:vale |vala )?(?:buth|kendra?|station) /)
  if (b) {
    s.boothAsked = Number(b[1])
    s.booth = booths.find(x => x.no === s.boothAsked) ?? booths.find(x => x.station === b[1]) ?? null
    t = t.replace(b[0], ' ')
  }
  const range = t.match(/ (\d{2,3}) (?:se|to|and|aur|or|tak)? ?(\d{2,3}) /)
  const above = t.match(/ (\d{2,3}) (?:sal |vars |years? )?(?:se |ke |ki )?(?:upar|jyada|adhik|above|plus|bade|badi)/) ?? t.match(/ (?:above|over|older than|more than) (\d{2,3}) /)
  const below = t.match(/ (\d{2,3}) (?:sal |vars |years? )?(?:se |ke |ki )?(?:kam|niche|nice|below|chote|choti)/) ?? t.match(/ (?:below|under|younger than|les than) (\d{2,3}) /)
  const exact = t.match(/ (\d{2,3}) (?:sal|vars|years?) /) ?? t.match(/ (?:age|umar|umra|ayu) (\d{2,3}) /)
  if (range) [s.min, s.max] = [Number(range[1]), Number(range[2])].sort((x, y) => x - y) as [number, number]
  else if (above) s.min = Number(above[1]) + 1
  else if (below) s.max = Number(below[1]) - 1
  else if (exact) s.min = s.max = Number(exact[1])
  if (/ (mahila\w*|orat\w*|aura?t\w*|female\w*|vomen|ladies|ladis|ladki\w*|stri\w*) /.test(t)) s.sex = 'F'
  else if (/ (purus\w*|mard\w*|male|males|admi\w*|gents|ladke) /.test(t) || (lang === 'en' && / men /.test(t))) s.sex = 'M'
  return s
}

/** "noorani madarsa kahan hai": number na ho to naam se booth dhundo. */
export function boothsByName(text: string, booths: Booth[]): Booth[] {
  const words = new Set(fold(text).split(' ').filter(w => w.length >= 4))
  const score = booths.map(b => new Set(fold(`${b.nameHi} ${b.nameEn ?? ''}`).split(' ').filter(w => words.has(w))).size)
  const best = Math.max(0, ...score)
  return best >= 2 ? booths.filter((_, i) => score[i] === best) : []
}

/** Server par bhejne se pehle lambe number aur voter ID chhupao. */
export const maskPii = (t: string) => t.replace(/[a-z]{2,4}[\s/]*\d(?:[\s/]*\d){4,}/gi, '####').replace(/[\d\u0966-\u096f]{4,}/g, '####').slice(0, 300)

export function count(counts: Count[], s: Pick<Slots, 'booth' | 'sex' | 'min' | 'max'>): number {
  let n = 0
  for (const [booth, age, sex, c] of counts)
    if ((!s.booth || s.booth.no === booth) && (!s.sex || s.sex === sex) && (s.min == null || age >= s.min) && (s.max == null || (age > 0 && age <= s.max))) n += c
  return n
}

const num = (n: number) => String(n).replace(/(\d)(?=(\d\d)+\d$)/g, '$1,') // 11603 -> 11,603

export const boothName = (b: Booth, lang: Lang) => (lang === 'hi' ? b.nameHi : b.nameEn || b.nameHi)

const SUGGEST: Record<Lang, string[]> = {
  hi: ['मेरा बूथ कहाँ है?', 'मेरा सीरियल नंबर क्या है?', 'वार्ड में कितने वोटर हैं?'],
  hing: ['Mera booth kahan hai?', 'Mera serial number kya hai?', 'Ward me kitne voter hain?'],
  en: ['Where is my booth?', 'What is my serial number?', 'How many voters are in the ward?'],
}

/** Bharosa kam ho to model ke top andaze sawal bana kar dikhate hain. User ka ek tap sahi jawab tak le jata hai. */
const ASK: Record<string, readonly [string, string, string]> = {
  help: ['आप क्या बता सकते हैं?', 'Aap kya bata sakte hain?', 'What can you tell me?'],
  my_booth: ['मेरा बूथ कहाँ है?', 'Mera booth kahan hai?', 'Where is my booth?'],
  my_serial: ['मेरा सीरियल नंबर क्या है?', 'Mera serial number kya hai?', 'What is my serial number?'],
  my_epic: ['मेरा वोटर आईडी नंबर क्या है?', 'Mera voter ID number kya hai?', 'What is my voter ID number?'],
  my_details: ['मेरी पूरी जानकारी दिखाओ', 'Meri puri details dikhao', 'Show my voter details'],
  my_address: ['सूची में मेरा पता क्या है?', 'List me mera address kya hai?', 'What is my address in the list?'],
  booth_list: ['वार्ड के सभी बूथ बताओ', 'Ward ke saare booth batao', 'List all booths'],
  ward_count: ['वार्ड में कितने वोटर हैं?', 'Ward me kitne voter hain?', 'How many voters are in the ward?'],
  booth_counts: ['हर बूथ पर कितने वोटर हैं?', 'Har booth par kitne voter hain?', 'How many voters in each booth?'],
  candidates: ['उम्मीदवार कौन कौन हैं?', 'Candidates kaun kaun hain?', 'Who are the candidates?'],
}
export function askText(label: string, lang: Lang, faqs: Faq[]): string | undefined {
  const f = faqs.find(x => `faq:${x.id}` === label)
  return f ? (f.questions.find(q => detectLang(q) === lang) ?? f.questions[0]) : ASK[label]?.[lang === 'hi' ? 0 : lang === 'hing' ? 1 : 2]
}
export function guesses(top: string[], lang: Lang, faqs: Faq[]): string[] {
  const qs = top.flatMap(l => askText(l, lang, faqs) ?? [])
  return [...new Set(qs.length < 3 ? [...qs, ...SUGGEST[lang]].slice(0, 3) : qs)]
}

const POLITICS = / (bjp|kangres|congres|modi|rahul gandhi|kejrival|ap party|bajpa|bhajpa|bsp|rlp) /

export function faqText(f: Faq, lang: Lang) {
  return (lang === 'hi' ? f.hi : lang === 'en' ? f.en || f.hi : f.hing || f.hi).trim()
}

export function answer(text: string, pack: WardPack, me: Me, prev?: { intent: string } | null, ui?: Lang): Reply {
  const lang = detectLang(text, ui)
  const p = predict(pack.model, text)
  const s = slots(text, lang, pack.booths)
  let intent = p.label
  let confidence = p.confidence

  // "aur mahila?" ya "booth 5 ka?" jaise adhoore sawal pichle sawal se jude hote hain
  const short = fold(text).split(' ').length <= 4
  const hasSlot = s.boothAsked != null || s.sex || s.min != null || s.max != null
  if (short && hasSlot && confidence < 0.8 && (prev?.intent === 'ward_count' || prev?.intent === 'booth_info')) {
    intent = prev.intent
    confidence = 1
  }
  if (POLITICS.test(` ${fold(text)} `) && intent !== 'candidates') {
    intent = 'political'
    confidence = 1
  }

  const faq = intent.startsWith('faq:') ? pack.faqs.find(f => `faq:${f.id}` === intent) : undefined
  const known = faq || INTENTS[intent]
  if (!known || confidence < MIN_CONFIDENCE) {
    return {
      lang, intent: 'unknown', confidence, understood: false, suggestions: guesses(p.top, lang, pack.faqs),
      text: {
        hi: 'मैं ठीक से समझ नहीं पाया। क्या आप इनमें से कुछ पूछना चाहते थे?',
        hing: 'Main theek se samajh nahi paya. Kya aap inme se kuch poochna chahte the?',
        en: "I didn't quite understand that. Did you mean one of these?",
      }[lang],
    }
  }
  return {
    lang, intent, confidence, understood: true,
    text: faq ? faqText(faq, lang) : say(intent, lang, pack, me, s, text),
    suggestions: ['greeting', 'help', 'out_of_scope', 'other_person'].includes(intent) ? SUGGEST[lang] : [],
  }
}

function say(intent: string, lang: Lang, pack: WardPack, me: Me, s: Slots, text = ''): string {
  const L = (hi: string, hing: string, en: string) => ({ hi, hing, en })[lang]
  const name = lang === 'hi' ? me.nameHi : me.nameEn
  const missing = L('सूची में दर्ज नहीं है', 'list me darj nahi hai', 'not recorded in the list')
  const mine = pack.booths.find(b => b.no === me.booth)
  const serial = me.serial ?? missing
  const boothLine = (b: Booth) =>
    L(`बूथ ${b.no} (मतदान केंद्र ${b.station})`, `Booth ${b.no} (matdan kendra ${b.station})`, `Booth ${b.no} (polling station ${b.station})`) + `\n${boothName(b, lang)}`

  switch (intent) {
    case 'greeting':
      return L(`नमस्ते ${name} जी! मैं इलेक्शन सारथी हूँ। अपने बूथ, वोटर विवरण या मतदान के बारे में पूछिए।`,
        `Namaste ${name} ji! Main Election Sarthi hoon. Apne booth, voter details ya voting ke baare me poochiye.`,
        `Hello ${name}! I am Election Sarthi. Ask me about your booth, your voter details or voting.`)
    case 'thanks':
      return L('आपका स्वागत है! मतदान ज़रूर करें।', 'Aapka swagat hai! Vote zaroor dein.', "You're welcome! Please do vote.")
    case 'help':
      return L('मैं बता सकता हूँ:\n• आपका बूथ, सीरियल नंबर और वोटर विवरण\n• वार्ड के आँकड़े\n• मतदान की जानकारी\n• उम्मीदवारों की सूची',
        'Main bata sakta hoon:\n• Aapka booth, serial number aur voter details\n• Ward ke aankde\n• Voting ki jaankari\n• Candidates ki list',
        'I can tell you:\n• Your booth, serial number and voter details\n• Ward statistics\n• Voting information\n• The list of candidates')
    case 'about_app':
      return L('इलेक्शन सारथी एक निष्पक्ष मतदाता सहायता ऐप है। यह चुनाव आयोग की आधिकारिक ऐप नहीं है और किसी पार्टी से जुड़ी नहीं है। अंतिम जानकारी चुनाव आयोग से मिलाएँ।',
        'Election Sarthi ek neutral voter sahayata app hai. Yeh Election Commission ki official app nahi hai aur kisi party se judi nahi hai. Antim jaankari Election Commission se milayein.',
        'Election Sarthi is a neutral voter help app. It is not an official Election Commission app and is not linked to any party. Please confirm final details with the Election Commission.')
    case 'my_booth':
      if (!mine) return missing
      return L('आपका मतदान केंद्र:', 'Aapka matdan kendra:', 'Your polling station:') + `\n${boothLine(mine)}\n` +
        L(`भाग संख्या ${me.part}, सीरियल नंबर ${serial}`, `Part number ${me.part}, serial number ${serial}`, `Part number ${me.part}, serial number ${serial}`)
    case 'my_serial':
      return L(`आपका सीरियल नंबर: ${serial}\nभाग संख्या: ${me.part}`, `Aapka serial number: ${serial}\nPart number: ${me.part}`, `Your serial number: ${serial}\nPart number: ${me.part}`)
    case 'my_epic':
      return L('आपका वोटर आईडी (EPIC) नंबर: ', 'Aapka voter ID (EPIC) number: ', 'Your voter ID (EPIC) number: ') + (me.epic ?? missing)
    case 'my_address':
      return L(`मकान नंबर: ${me.house ?? missing}\nक्षेत्र: ${me.area ?? missing}\nवार्ड: ${me.ward}`,
        `Ghar number: ${me.house ?? missing}\nArea: ${me.area ?? missing}\nWard: ${me.ward}`,
        `House number: ${me.house ?? missing}\nArea: ${me.area ?? missing}\nWard: ${me.ward}`)
    case 'my_details': {
      const rel = { F: L('पिता', 'Pita', 'Father'), H: L('पति', 'Pati', 'Husband'), M: L('माता', 'Mata', 'Mother') }[me.relation] ?? L('संबंधी', 'Sambandhi', 'Relative')
      const sex = me.sex === 'M' ? L('पुरुष', 'Purush', 'Male') : me.sex === 'F' ? L('महिला', 'Mahila', 'Female') : missing
      return [
        `${L('नाम', 'Naam', 'Name')}: ${name}`,
        `${rel}: ${lang === 'hi' ? me.relHi : me.relEn}`,
        `${L('उम्र', 'Umar', 'Age')}: ${me.age ?? missing}`,
        `${L('लिंग', 'Ling', 'Gender')}: ${sex}`,
        `EPIC: ${me.epic ?? missing}`,
        `${L('वार्ड', 'Ward', 'Ward')}: ${me.ward}`,
        `${L('भाग', 'Part', 'Part')}: ${me.part}, ${L('सीरियल', 'Serial', 'Serial')}: ${serial}`,
        mine ? `${L('बूथ', 'Booth', 'Booth')}: ${mine.no} (${mine.station}), ${boothName(mine, lang)}` : '',
      ].filter(Boolean).join('\n')
    }
    case 'booth_info': {
      if (s.boothAsked != null && !s.booth) {
        const last = pack.booths.length
        return L(`वार्ड ${pack.ward} में बूथ ${s.boothAsked} नहीं है। यहाँ ${last} बूथ हैं।`, `Ward ${pack.ward} me booth ${s.boothAsked} nahi hai. Yahan ${last} booth hain.`, `Ward ${pack.ward} has no booth ${s.boothAsked}. There are ${last} booths here.`)
      }
      if (!s.booth) {
        const named = boothsByName(text, pack.booths)
        return named.length ? named.map(boothLine).join('\n\n') : say('booth_list', lang, pack, me, s)
      }
      const b = s.booth
      return `${boothLine(b)}\n` + L(`कुल वोटर: ${num(b.total)} (पुरुष ${num(b.male)}, महिला ${num(b.female)})`, `Kul voter: ${num(b.total)} (purush ${num(b.male)}, mahila ${num(b.female)})`, `Total voters: ${num(b.total)} (${num(b.male)} men, ${num(b.female)} women)`)
    }
    case 'booth_list':
      return L(`वार्ड ${pack.ward} के ${pack.booths.length} बूथ:`, `Ward ${pack.ward} ke ${pack.booths.length} booth:`, `The ${pack.booths.length} booths in ward ${pack.ward}:`) +
        '\n' + pack.booths.map(b => `${b.no}. (${b.station}) ${boothName(b, lang)}`).join('\n')
    case 'booth_counts':
      return L('बूथ के हिसाब से वोटर:', 'Booth ke hisaab se voter:', 'Voters by booth:') + '\n' + pack.booths.map(b => `${L('बूथ', 'Booth', 'Booth')} ${b.no}: ${num(b.total)}`).join('\n')
    case 'ward_count': {
      if (s.boothAsked != null && !s.booth) return say('booth_info', lang, pack, me, s)
      const n = num(count(pack.counts, s))
      const where = s.booth ? L(`बूथ ${s.booth.no}`, `Booth ${s.booth.no}`, `Booth ${s.booth.no}`) : L(`वार्ड ${pack.ward}`, `Ward ${pack.ward}`, `Ward ${pack.ward}`)
      const who = s.sex === 'F' ? L('महिला वोटर', 'mahila voter', 'women voters') : s.sex === 'M' ? L('पुरुष वोटर', 'purush voter', 'men voters') : L('वोटर', 'voter', 'voters')
      const age =
        s.min != null && s.max != null ? (s.min === s.max ? L(`${s.min} साल के `, `${s.min} saal ke `, ` aged ${s.min}`) : L(`${s.min} से ${s.max} साल के `, `${s.min} se ${s.max} saal ke `, ` aged ${s.min} to ${s.max}`))
        : s.min != null ? L(`${s.min - 1} साल से ऊपर के `, `${s.min - 1} saal se upar ke `, ` older than ${s.min - 1}`)
        : s.max != null ? L(`${s.max + 1} साल से कम के `, `${s.max + 1} saal se kam ke `, ` younger than ${s.max + 1}`)
        : ''
      const base = L(`${where} में ${age}${n} ${who} हैं।`, `${where} me ${age}${n} ${who} hain.`, `${where} has ${n} ${who}${age}.`)
      if (s.sex || age) return base
      const m = num(count(pack.counts, { ...s, sex: 'M' }))
      const f = num(count(pack.counts, { ...s, sex: 'F' }))
      return base + '\n' + L(`पुरुष: ${m}, महिला: ${f}`, `Purush: ${m}, mahila: ${f}`, `Men: ${m}, women: ${f}`)
    }
    case 'candidates':
      if (!pack.candidates.length) return L('उम्मीदवारों की जानकारी अभी जोड़ी नहीं गई है।', 'Candidates ki jaankari abhi jodi nahi gayi hai.', 'Candidate information has not been added yet.')
      return L(`वार्ड ${pack.ward} के उम्मीदवार:`, `Ward ${pack.ward} ke candidates:`, `Candidates in ward ${pack.ward}:`) + '\n' +
        pack.candidates.map(c => `• ${c.name} (${c.party || L('निर्दलीय', 'Nirdaliya', 'Independent')})${c.symbol ? `, ${L('चिह्न', 'chinh', 'symbol')}: ${c.symbol}` : ''}${c.about ? `\n  ${c.about}` : ''}`).join('\n')
    case 'political':
      return L('मैं निष्पक्ष हूँ, इसलिए किसी पार्टी या उम्मीदवार के बारे में राय नहीं देता। वोट आपका अपना और गोपनीय फ़ैसला है। चाहें तो उम्मीदवारों की सूची पूछ सकते हैं।',
        'Main neutral hoon, isliye kisi party ya candidate par raay nahi deta. Vote aapka apna aur gupt faisla hai. Chahein to candidates ki list pooch sakte hain.',
        'I am neutral, so I do not give opinions on any party or candidate. Your vote is your own secret choice. You can ask me for the list of candidates.')
    case 'other_person':
      return L('निजता के कारण मैं किसी और का विवरण नहीं बता सकता। परिवार के सदस्य को उनके नाम और वोटर आईडी से "सदस्य जोड़ें" में जोड़ सकते हैं।',
        'Privacy ke kaaran main kisi aur ki details nahi bata sakta. Parivaar ke sadasya ko unke naam aur voter ID se "Sadasya jodein" me jod sakte hain.',
        'For privacy I cannot share another person\'s details. You can add a family member with their name and voter ID under "Add member".')
    default:
      return L('मैं सिर्फ़ चुनाव और मतदान से जुड़े सवालों में मदद कर सकता हूँ।', 'Main sirf election aur voting se jude sawalon me madad kar sakta hoon.', 'I can only help with election and voting questions.')
  }
}

/**
 * LLM jawab nahi likhta, sirf chunta hai ki user in sawalon me se kya pooch raha hai. Jawab phir data ya FAQ se hi aata hai.
 * Khud likhne par chhote LLM ne jaanch me "booth me mobile le ja sakte hain" jaisi galat baatein likhi thi.
 */
export const llmPick = (options: string[]) => `A voter in India asks a question in Hindi, Hinglish or English. Which of these questions is the voter asking?

${options.map((o, i) => `${i + 1}. ${o}`).join('\n')}
0. None of these

Reply with one digit only.`
/** LLM is ek ank ke alawa kuch bol hi nahi sakta */
export const llmGrammar = (options: string[]) => `root ::= [0-${options.length}]`
