import { fold, numberWords } from './normalize.ts'
import type { Lang } from './types.ts'

/** Har shabd isi list ka ho. "haan" haan hai, par "haan mahila voter batao" naya sawal hai. */
export const only = (text: string, words: Set<string>) => {
  const w = fold(text).split(' ').filter(Boolean)
  return w.length > 0 && w.length <= 6 && w.every(x => words.has(x))
}
export const wordSet = (s: string) => new Set(s.split(/\s+/).map(fold))

const REPEAT = wordSet('फिर से दोबारा दुबारा बोलो बोलिए बताओ बताइए बताना सुनाओ एक बार और क्या कहा बोला आपने phir dobara dubara bolo boliye batao bataiye sunao ek baar aur kya kaha aapne repeat again say that please')
const AGAIN = / (fir|dobara|dubara|repeat|again|kaha|bola|bolo|bolie) /
const END = / (kol|kaul|cal|fon|fone) (ko )?(ka do|(kat|rakh|band|samapt|khatm|khatam)\w*) | end (the )?cal |^ (bye|bai|bye bye|alavida|alvida|band karo|band kar do|bas karo|bas|stop) $/

/** Call ke hukm. Baaki sab sawal hai. */
export function command(text: string): 'end' | 'repeat' | null {
  const t = ` ${fold(text)} `
  if (END.test(t)) return 'end'
  return AGAIN.test(t) && only(text, REPEAT) ? 'repeat' : null
}

/** Mic aas-paas ki baatein bhi sun leta hai. Na samjhi baat admin tak tabhi jaye jab woh chunav ki ho. */
export const aboutElection = (text: string) => / (vot|buth|matad|matd|chunav|election|ileks|umida?var|candidate|kaindi|evm|nota|blo|epic|vard|ward|suchi|list|card|kard|serial|siriyal|report|riport)/.test(` ${fold(text)}`)

const COMMON = `हाँ|हां|जी हाँ|हाँ बना दो|बना दीजिए|बना दो|ठीक है|ओके|नहीं|जी नहीं|नहीं चाहिए|रहने दो|रिपोर्ट बना दो|रिपोर्ट चाहिए|पूरी रिपोर्ट बना दो|पूरे वार्ड की रिपोर्ट|महिला वोटर की रिपोर्ट|पुरुष वोटर की रिपोर्ट|इसकी रिपोर्ट बना दो
और महिला|और पुरुष|महिला कितनी हैं|पुरुष कितने हैं|टोटल कितने वोटर हैं|कुल कितने वोटर हैं|कुल वोटर बताओ|महिला वोटर बताइए|पुरुष वोटर बताइए|युवा वोटर कितने हैं|बुजुर्ग वोटर कितने हैं|मुस्लिम वोटर कितने हैं|सबसे ज्यादा वोटर किस बूथ में हैं|सबसे कम वोटर किस बूथ में हैं
फिर से बोलो|दोबारा बताओ|कॉल काट दो|बंद करो|मुझे बताइए|मुझे बताओ`.split(/[|\n]/)

/**
 * Bina internet sunne wale engine ko batao ki kis tarah ki baatein aa sakti hain. Shor me sahi jawab 34 me se 15 se badh kar 25 hue (30 Dec 2026).
 * Jo shabd yahan na ho woh offline suna hi nahi jayega. FAQ aur booth ke naam pack se apne aap aate hain.
 */
export const grammar = (sentences: string[]) => JSON.stringify([...new Set([
  ...COMMON, ...sentences,
  ...numberWords.flatMap(w => [`बूथ नंबर ${w} में कितने वोटर हैं`, `बूथ ${w} की रिपोर्ट`, `बूथ ${w} कहाँ है`, `${w} साल से ऊपर के वोटर`, `${w} से`, `से ${w} साल के वोटर`]),
].map(s => s.replace(/[^\u0900-\u0963 ]+/g, ' ').replace(/\s+/g, ' ').trim()).filter(Boolean)), '[unk]'])

/** Screen ka text -> bolne layak. Lambi list me pehli line aur aakhri sawal hi; poori list screen par dikhti hai. */
export function speakable(text: string, lang: Lang): string {
  let lines = text.split('\n').map(l => l.trim()).filter(Boolean)
  if (lines.length > 9 || text.length > 450)
    lines = [lines[0]!, lang === 'en' ? 'The full list is on your screen.' : 'पूरी जानकारी स्क्रीन पर है।', ...(lines.at(-1)!.endsWith('?') ? [lines.at(-1)!] : [])]
  return lines.join('\n')
    .replace(/[A-Z]{2,4}[/\d]{5,}/g, m => [...m.replace(/\//g, '')].join(' ')) // voter ID akshar-akshar
    .replace(/[•°]/g, ' ').replace(/[()]/g, ', ')
    .replace(/([।.?!:,])?\n/g, (_, end) => `${end ?? (lang === 'en' ? '.' : '।')} `)
    .replace(/ +([,।.?!])/g, '$1').replace(/,\s*([,।.])/g, '$1').replace(/\s+/g, ' ').trim()
}
