import RNBU from 'react-native-blob-util'
import { initLlama, installJsi, type LlamaContext } from 'llama.rn'
import { llmGrammar, llmPick } from '../../shared/answer.ts'
import type { LlmInfo } from '../../shared/types.ts'

const { fs } = RNBU
const dir = fs.dirs.DocumentDir
const file = (i: LlmInfo) => `${dir}/llm-${i.sha256.slice(0, 16)}.gguf`

export const isInstalled = (i: LlmInfo) => fs.exists(file(i))
export const hasPart = (i: LlmInfo) => fs.exists(`${file(i)}.tmp.part`)

/** 32-bit phones par llama.rn ki library hoti hi nahi */
export const supported = () => installJsi().then(() => true, () => false)

export async function ramGb(): Promise<number> {
  const text = (await fs.readFile('/proc/meminfo', 'utf8')) as string
  return Number(text.match(/MemTotal:\s+(\d+)/)?.[1] ?? 0) / 1048576
}

export async function download(i: LlmInfo, onProgress: (f: number) => void): Promise<'ok' | 'space' | 'fail'> {
  const { free } = await fs.df()
  if (free < i.size * 1.1) return 'space'
  const tmp = `${file(i)}.tmp`
  try {
    await RNBU.config({ path: tmp, resumable: true }).fetch('GET', i.url).progress({ interval: 500 }, n => onProgress(Number(n) / i.size))
    // Adhoori ya badli hui file kabhi load na ho
    if ((await fs.hash(tmp, 'sha256')).toLowerCase() !== i.sha256) {
      await fs.unlink(tmp)
      return 'fail'
    }
    await fs.mv(tmp, file(i))
    await cleanup(i)
    return 'ok'
  } catch {
    return 'fail'
  }
}

/** Is model ke alawa purani saari model files hatao. null = sab hatao. */
export async function cleanup(keep: LlmInfo | null) {
  await release()
  for (const f of (await fs.ls(dir)) as unknown as string[]) if (f.startsWith('llm-') && (!keep || !file(keep).endsWith(f))) await fs.unlink(`${dir}/${f}`)
}

let ctx: { id: string; c: LlamaContext } | null = null
export async function release() {
  const old = ctx
  ctx = null
  await old?.c.release()
}

/** User ka sawal options me se kaunsa hai? null = koi nahi. LLM khud kuch nahi likhta, isliye galat jaankari bana nahi sakta. */
export async function pick(i: LlmInfo, text: string, options: string[]): Promise<string | null> {
  if (ctx?.id !== i.sha256) {
    await release()
    ctx = { id: i.sha256, c: await initLlama({ model: file(i), n_ctx: 1024, n_threads: 4, n_gpu_layers: 0, use_mmap: true }) }
  }
  const r = await ctx.c.completion({
    messages: [{ role: 'system', content: llmPick(options) }, { role: 'user', content: text }],
    jinja: true, enable_thinking: false, n_predict: 1, temperature: 0, grammar: llmGrammar(options),
  })
  return options[Number(r.text.trim()) - 1] ?? null
}
