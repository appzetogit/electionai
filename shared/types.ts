export type Lang = 'hi' | 'hing' | 'en'

/** Voter ka apna record. Server phone ko sirf yahi bhejta hai. APK ke andar poori list hai, par har record alag band (backend/src/vault.ts). */
export interface Me {
  ward: number
  part: number
  booth: number
  serial: number | null
  epic: string | null
  nameEn: string
  nameHi: string
  relEn: string
  relHi: string
  relation: string // F pita, H pati, M mata, O anya
  age: number | null
  sex: string | null
  house: string | null
  area: string | null
}

export interface Booth {
  no: number
  station: string // asli matdan kendra number, jaise "216"
  nameHi: string
  nameEn: string | null
  male: number
  female: number
  total: number
}

/** [booth, umar, 'M' | 'F' | '', ginti]. Sirf ginti, kisi ka naam nahi. */
export type Count = [number, number, string, number]

export interface Faq {
  id: number
  questions: string[]
  hi: string
  hing: string
  en: string
}

export interface Candidate {
  name: string
  party: string
  symbol: string
  about: string
}

export interface Model {
  version: number
  labels: string[]
  dim: number
  scale: number[] // har label ke int8 weights ka scale
  weights: string // base64 int8, labels.length * dim
  bias: number[]
}

export interface LlmInfo {
  name: string
  url: string
  sha256: string
  size: number
  minRamGb: number
}

export interface WardPack {
  ward: number
  booths: Booth[]
  counts: Count[]
  faqs: Faq[]
  candidates: Candidate[]
  model: Model
  llm: LlmInfo | null
}
