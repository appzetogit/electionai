import type { Lang } from './types.ts'

// Devanagari ko Latin me badalte hain taaki "मेरा बूथ" aur "mera booth" model ko ek jaise dikhein.
const CONS: Record<string, string> = {
  क: 'k', ख: 'kh', ग: 'g', घ: 'gh', ङ: 'n', च: 'ch', छ: 'ch', ज: 'j', झ: 'jh', ञ: 'n', ट: 't', ठ: 'th', ड: 'd',
  ढ: 'dh', ण: 'n', त: 't', थ: 'th', द: 'd', ध: 'dh', न: 'n', प: 'p', फ: 'f', ब: 'b', भ: 'bh', म: 'm', य: 'y',
  र: 'r', ल: 'l', ळ: 'l', व: 'v', श: 'sh', ष: 'sh', स: 's', ह: 'h',
}
const VOWEL: Record<string, string> = {
  अ: 'a', आ: 'a', इ: 'i', ई: 'i', उ: 'u', ऊ: 'u', ऋ: 'ri', ए: 'e', ऐ: 'ai', ओ: 'o', औ: 'au', ऑ: 'o', ऍ: 'e',
}
const SIGN: Record<string, string> = {
  'ा': 'a', 'ि': 'i', 'ी': 'i', 'ु': 'u', 'ू': 'u', 'ृ': 'ri', 'े': 'e', 'ै': 'ai', 'ो': 'o', 'ौ': 'au', 'ॉ': 'o', 'ॅ': 'e',
}

// Angrezi ke chhote naam Hindi me bole hue: "ईवीएम" aur "EVM" ek hi shabd hain
const ABBR: Record<string, string> = { ईवीएम: 'evm', बीएलओ: 'blo', आईडी: 'id', एपिक: 'epic', ईपिक: 'epic' }
const ABBR_RE = new RegExp(Object.keys(ABBR).join('|'), 'g')

export function translit(s: string): string {
  const t = [...s.replace(ABBR_RE, m => ABBR[m]!).normalize('NFD').replace(/\u093c/g, '')]
  let out = ''
  for (let i = 0; i < t.length; i++) {
    const c = t[i]!
    const next = t[i + 1] ?? ''
    if (CONS[c]) {
      out += CONS[c]
      // "a" ki awaaz: matra ya halant na ho, aur shabd ka aakhri akshar na ho
      if (!SIGN[next] && next !== '\u094d' && /[\u0900-\u0965]/.test(next)) out += 'a'
    } else if (VOWEL[c]) out += VOWEL[c]
    else if (SIGN[c]) out += SIGN[c]
    else if (c === '\u0902') out += 'n'
    else if (c >= '\u0966' && c <= '\u096f') out += c.charCodeAt(0) - 0x966
    else if (c < '\u0900' || c > '\u097f') out += c
    else if (c === '\u0964') out += ' '
  }
  return out
}

/** Bolne me ek jaisi spelling ek kar do: RAPHIK = RAFEEQ = रफ़ीक, booth = बूथ. */
export function fold(s: string): string {
  return translit(s)
    .toLowerCase()
    .replace(/ph/g, 'f')
    .replace(/sh/g, 's')
    .replace(/ee/g, 'i')
    .replace(/oo/g, 'u')
    .replace(/z/g, 'j')
    .replace(/w/g, 'v')
    .replace(/q|ck/g, 'k')
    .replace(/([a-z])\1+/g, '$1')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

/** Naam ka dhaancha: h aur beech ke vowels hata kar. MOHAMMAD = MUHAMMED = mmd. */
const skeleton = (w: string) => w[0] + w.slice(1).replace(/[aeiouyh]/g, '')

const nameWords = (s: string) =>
  fold(s.replace(/[°.]/g, ' ')).split(' ').filter(Boolean).map(w => (['mo', 'md', 'mohd', 'mohmd', 'mhd'].includes(w) ? 'mohamad' : w))

/**
 * User ka likha naam list ke naam se milta hai? Pehla naam milna zaroori, baaki me ek shabd ka farq chalega.
 * List me "A RAJJAK" ho to "Abdul Razzak", "A Rajjak" aur "Razzak" teeno chalenge.
 */
export function sameName(typed: string, ...listed: (string | null)[]): boolean {
  const a = nameWords(typed)
  if (!a.some(w => w.length >= 2)) return false
  return listed.some(name => {
    const b = nameWords(name ?? '')
    if (!b.length) return false
    const sb = b.map(skeleton)
    const hits = a.filter(w => w.length >= 2 && sb.includes(skeleton(w))).length
    if (b[0]!.length === 1 || a[0]!.length === 1) return hits >= 1 && (a[0]![0] === b[0]![0] || (a.length === 1 && b[0]!.length === 1))
    return sb[0] === skeleton(a[0]!) ? hits >= Math.min(a.length, b.length) - 1 : hits >= 2 && hits === a.length
  })
}

// vote, number, list, total dono bhashaon me bole jaate hain, isliye inse bhasha tay nahi hoti
const EN = new Set(
  'what where which who when how many much is are am the my your of in for do does can i to my show tell please there and me a an about should will'.split(' '),
)
const HING = new Set(
  'mera meri mere kya ky kia kaha kahan kha kidhar hai h he hain ho hu kitne kitni kitna ka ki ke ko se mein mai main kaun kon kaise kese kab batao bata btao dikhao aur nahi nhi chahiye karna kare karu hum humara yaha apna apni sab wala wale log konsa kaunsa mujhe muje dalna dena jana du doon dun kis kisko kisi kisne kaunse konse kahaan ye yeh wo woh karo kr hoga hota hoti hote hoon tha thi liye bina naam umar pata milega batado bataiye'.split(' '),
)

/** unsure: jab shabdon se pata na chale ("booth 5"), tab app ki bhasha */
export function detectLang(s: string, unsure: Lang = 'hing'): Lang {
  if (/[\u0900-\u097f]/.test(s)) return 'hi'
  let score = 0
  for (const w of s.toLowerCase().split(/[^a-z]+/)) score += (EN.has(w) ? 1 : 0) - (HING.has(w) ? 1.5 : 0)
  return score > 0 ? 'en' : score < 0 ? 'hing' : unsure
}
