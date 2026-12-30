import { answer, type Reply } from '../../shared/answer.ts'
import { aboutElection } from '../../shared/speech.ts'
import type { Lang, Me, WardPack } from '../../shared/types.ts'
import * as llm from './llm.ts'
import { enqueue } from './store.ts'

export interface Asked {
  reply: Reply
  /** LLM ne sawal ko aise samjha */
  ai?: string
  /** Bolne wala text. Hinglish app me screen Hinglish, par bolne ke liye Devanagari, warna uchcharan bigadta hai. */
  aloud: string
}

/** Sawal -> jawab. Chat aur Election AI dono yahi chalate hain. Na samjhe to LLM (ho to) chunti hai, aur sawal admin ke inbox me jata hai. */
export async function ask(q: string, cur: { pack: WardPack; me: Me }, prev: Reply | null, ui: Lang, o: { voice?: boolean; thinking?: (r: Reply) => void } = {}): Promise<Asked> {
  const { pack, me } = cur
  const get = (text: string, p: Reply | null, lang: Lang) => {
    const reply = answer(text, pack, me, p, lang, o.voice ? ui : undefined)
    const said = ui === 'hing' && o.voice ? answer(text, pack, me, p, 'hi', 'hi') : reply
    return { reply, aloud: said.understood ? said.text : [said.text, ...said.suggestions.slice(0, 2)].join('\n') }
  }
  const first = get(q, prev, ui)
  if (first.reply.understood) return first
  const { reply } = first
  let ai: string | null = null
  if (pack.llm && (await llm.isInstalled(pack.llm))) {
    o.thinking?.(reply)
    ai = await llm.pick(pack.llm, q, reply.suggestions).catch(() => null)
  }
  if (!o.voice || aboutElection(q)) enqueue({ text: q, lang: reply.lang, intent: 'unknown', confidence: reply.confidence, disliked: false })
  if (!ai) return first
  const r = get(ai, null, reply.lang)
  return { ...r, ai, reply: { ...r.reply, suggestions: reply.suggestions.filter(x => x !== ai) } }
}
