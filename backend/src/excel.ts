import readXlsx from 'read-excel-file/node'
import { fold } from '../../shared/normalize.ts'
import { col, tx, type Doc } from './db.ts'
import { AppError } from './errors.ts'

export interface VoterRow {
  key: string; ward: number; part: number; booth: number; serial: number | null; epic: string | null; epic4: string | null
  nameEn: string; nameHi: string; relEn: string; relHi: string; relation: string
  age: number | null; sex: string | null; house: string | null; area: string | null
  station: string; stationName: string
}

const REQUIRED = ['WARDNO', 'PARTNO', 'V_FNAME_EN', 'V_FNAME_HI']

/** Excel -> saaf rows. Galat row chhodi jati hai aur admin ko dikhti hai; chupchaap kuch nahi hota. */
export async function parseExcel(file: Buffer) {
  let grid: unknown[][]
  try {
    grid = (await readXlsx(file))[0]!.data as unknown[][]
  } catch {
    throw new AppError(400, 'bad_excel', 'Yeh file .xlsx ki tarah nahi khul rahi. Excel se dobara .xlsx me save karke dalein.')
  }
  const head = (grid[0] ?? []).map(h => String(h ?? '').trim().toUpperCase())
  const missing = REQUIRED.filter(c => !head.includes(c))
  if (missing.length) throw new AppError(400, 'missing_columns', `Excel me yeh columns nahi mile: ${missing.join(', ')}`)

  const errors: string[] = []
  const warnings: Record<string, number> = {}
  const warn = (k: string) => (warnings[k] = (warnings[k] ?? 0) + 1)
  const rows: VoterRow[] = []
  const seen = new Set<string>()

  grid.slice(1).forEach((r, i) => {
    const s = (c: string) => String(r[head.indexOf(c)] ?? '').trim().replace(/\s+/g, ' ')
    const int = (c: string) => (/^\d+(\.0+)?$/.test(s(c)) ? Number(s(c)) : null)
    if (r.every(v => v == null || v === '')) return
    const ward = int('WARDNO')
    const part = int('PARTNO')
    const nameEn = [s('V_FNAME_EN'), s('V_LNAME_EN')].filter(Boolean).join(' ')
    const nameHi = [s('V_FNAME_HI'), s('V_LNAME_HI')].filter(Boolean).join(' ')
    if (!ward || !part || !(nameEn || nameHi)) {
      errors.push(`Row ${i + 2}: ward, part ya naam khaali hai`)
      return
    }
    const epic = s('IDCARD').toUpperCase().replace(/[^A-Z0-9/]/g, '') || null
    const relEn = [s('VR_FNAME_EN'), s('VR_LNAME_EN')].filter(Boolean).join(' ')
    const relHi = [s('VR_FNAME_HI'), s('VR_LNAME_HI')].filter(Boolean).join(' ')
    const serial = int('SERIAL_NO')
    const age = int('AGE')
    const sex = s('SEX').toUpperCase()
    const okAge = age != null && age >= 18 && age <= 120
    if (!epic) warn('EPIC number khaali')
    if (serial == null) warn('Serial number khaali')
    if (!okAge) warn('Umar khaali ya galat')
    if (sex !== 'M' && sex !== 'F') warn('Ling (M/F) khaali')
    const key = `${ward}:${epic ?? `${part}:${serial}:${fold(nameEn || nameHi)}:${fold(relEn || relHi)}`}`
    if (seen.has(key)) {
      errors.push(`Row ${i + 2}: yeh voter pehle aa chuka hai (duplicate)`)
      return
    }
    seen.add(key)
    const ps = s('PS_HI') || s('PS_EN')
    const m = ps.match(/(\d+)\s*-\s*(.+)$/)
    const house = s('HOUSE_NO')
    rows.push({
      key, ward, part, serial, epic, epic4: epic?.replace(/\D/g, '').slice(-4) || null, booth: int('BOOTH_NO') || part,
      nameEn: nameEn || nameHi, nameHi: nameHi || nameEn, relEn: relEn || relHi, relHi: relHi || relEn, relation: s('RELATION').toUpperCase() || 'O',
      age: okAge ? age : null, sex: sex === 'M' || sex === 'F' ? sex : null,
      house: /^0*$/.test(house) ? null : house, area: s('SECTION') || s('VILLAGE') || null,
      station: m?.[1] ?? String(int('BOOTH_NO') || part), stationName: m?.[2]?.trim() || ps || `Booth ${part}`,
    })
  })
  if (!rows.length) throw new AppError(400, 'empty', 'Excel me ek bhi sahi voter nahi mila.')
  return { rows, errors, warnings }
}

export async function summarize(p: Awaited<ReturnType<typeof parseExcel>>) {
  const wards = [...new Set(p.rows.map(r => r.ward))].sort((a, b) => a - b)
  const old = new Set((await col('voters').find({ ward: { $in: wards } }, { projection: { _id: 1 } }).toArray()).map(v => v._id))
  const same = p.rows.filter(r => old.has(r.key)).length
  return {
    wards, total: p.rows.length, booths: new Set(p.rows.map(r => `${r.ward}:${r.booth}`)).size,
    added: p.rows.length - same, removed: old.size - same, kept: same,
    errorCount: p.errors.length, errors: p.errors.slice(0, 50), warnings: p.warnings,
  }
}

/** Ward ka purana data hata kar naya dalo. Beech me fail ho to us ward ka purana data waise hi rahega. */
export async function applyRows(rows: VoterRow[]) {
  // Har ward ki alag transaction: MongoDB ki seema 60 second hai, aur free Atlas par 11,600 voters ~20 second lete hain
  for (const ward of new Set(rows.map(r => r.ward))) await applyWard(ward, rows.filter(r => r.ward === ward))
}

async function applyWard(ward: number, rows: VoterRow[]) {
  const booths = new Map<string, Doc>()
  const voters = rows.map((r): Doc => {
    const booth = `${r.ward}:${r.booth}`
    if (!booths.has(booth)) booths.set(booth, { _id: booth, ward: r.ward, no: r.booth, station: r.station, name_hi: r.stationName, name_en: null })
    return {
      _id: r.key, ward: r.ward, part: r.part, booth: r.booth, serial: r.serial, epic: r.epic, epic4: r.epic4, name_en: r.nameEn, name_hi: r.nameHi,
      rel_en: r.relEn, rel_hi: r.relHi, relation: r.relation, age: r.age, sex: r.sex, house: r.house, area: r.area,
      search: ` ${fold(r.nameEn)} | ${fold(r.nameHi)} | ${(r.epic ?? '').toLowerCase()}`,
    }
  })
  await tx(async session => {
    // Admin ka likha English naam tab tak rahe jab tak booth ka Hindi naam na badle
    for (const old of await col('booths').find({ ward }, { session }).toArray()) {
      const b = booths.get(String(old._id))
      if (b) b.name_en = b.name_hi === old.name_hi ? old.name_en : null
    }
    await col('voters').deleteMany({ ward }, { session })
    await col('voters').insertMany(voters, { session })
    await col('booths').deleteMany({ ward }, { session })
    await col('booths').insertMany([...booths.values()], { session })
  })
}
