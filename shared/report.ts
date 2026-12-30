import { boothName, count, num, sliceName, type Slice } from './answer.ts'
import type { Lang, WardPack } from './types.ts'

/** PDF ka saara text. Report.kt ise waise hi chhapta hai, isliye bhasha aur ginti yahin tay hoti hai. */
export interface ReportDoc {
  file: string
  title: string
  sub: string
  tables: { head: string[]; rows: string[][] }[]
  foot: string
}

const BANDS = [[18, 25], [26, 40], [41, 60], [61, 120]] as const

export function buildReport(pack: WardPack, s: Slice, lang: Lang, date: string): ReportDoc {
  const L = (hi: string, hing: string, en: string) => ({ hi, hing, en })[lang]
  const n = (x: Partial<Slice> = {}) => count(pack.counts, { ...s, ...x })
  const men = L('पुरुष', 'Purush', 'Men')
  const women = L('महिला', 'Mahila', 'Women')
  const total = L('कुल', 'Kul', 'Total')
  const unknown = L('दर्ज नहीं', 'Darj nahi', 'Not recorded')
  // Ling pehle se chuna ho to mahila/purush ke alag khaane bekaar hain
  const cells = (x: Partial<Slice>) => [num(n(x)), ...(s.sex ? [] : [num(n({ ...x, sex: 'M' })), num(n({ ...x, sex: 'F' }))])]
  const cols = s.sex ? [total] : [total, men, women]

  const sum: string[][] = [[L('कुल वोटर', 'Kul voter', 'Total voters'), num(n())]]
  if (!s.sex) {
    const [m, f] = [n({ sex: 'M' }), n({ sex: 'F' })]
    sum.push([men, num(m)], [women, num(f)])
    if (n() > m + f) sum.push([L('लिंग दर्ज नहीं', 'Ling darj nahi', 'Gender not recorded'), num(n() - m - f)])
  }

  const ages = BANDS.flatMap(([lo, hi]) => {
    const x = { min: Math.max(lo, s.min ?? lo), max: Math.min(hi, s.max ?? hi) }
    return x.min <= x.max && n(x) ? [[x.max === 120 ? L(`${x.min} या ऊपर`, `${x.min} ya upar`, `${x.min} or above`) : `${x.min}-${x.max}`, ...cells(x)]] : []
  })
  // Jin voters ki umar list me nahi, warna jod total se kam aata
  const known = { min: Math.max(18, s.min ?? 18), max: Math.min(120, s.max ?? 120) }
  if (n() > n(known)) {
    const all = [{}, { sex: 'M' as const }, { sex: 'F' as const }].slice(0, cols.length)
    ages.push([unknown, ...all.map(x => num(n(x) - n({ ...x, ...known })))])
  }

  return {
    file: `report-ward-${pack.ward}${s.booth ? `-booth-${s.booth.no}` : ''}${s.sex ? (s.sex === 'F' ? '-mahila' : '-purush') : ''}${s.min != null || s.max != null ? `-${s.min ?? 18}-${s.max ?? 120}` : ''}.pdf`,
    title: L('वोटर रिपोर्ट', 'Voter report', 'Voter report'),
    sub: [sliceName(s, lang, pack.ward), s.booth && `${boothName(s.booth, lang)} (${s.booth.station})`, date].filter(Boolean).join('\n'),
    tables: [
      { head: [L('सारांश', 'Saaransh', 'Summary'), L('वोटर', 'Voter', 'Voters')], rows: sum },
      { head: [L('उम्र', 'Umar', 'Age'), ...cols], rows: ages },
      ...(s.booth ? [] : [{ head: [L('बूथ', 'Booth', 'Booth'), ...cols], rows: pack.booths.map(b => [`${b.no}. ${boothName(b, lang)} (${b.station})`, ...cells({ booth: b })]) }]),
    ],
    foot: L('इलेक्शन सारथी ऐप से बनी। यह चुनाव आयोग की आधिकारिक रिपोर्ट नहीं है। इसमें किसी वोटर का नाम नहीं है।',
      'Election Sarthi app se bani. Yeh Election Commission ki official report nahi hai. Isme kisi voter ka naam nahi hai.',
      'Made with the Election Sarthi app. This is not an official Election Commission report. It contains no voter names.'),
  }
}
