import { useEffect, useState } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import type { LlmInfo } from '../../../shared/types.ts'
import * as llm from '../llm.ts'
import { useStore } from '../store.ts'
import { type Key, tr } from '../strings.ts'
import { Button, C, Notice } from '../ui.tsx'

/** Home par tabhi dikhta hai jab admin ne LLM joda ho */
export function BigAi({ info }: { info: LlmInfo }) {
  const { lang } = useStore()
  const t = (k: Key) => tr(k, lang)
  const [state, setState] = useState<'check' | 'none' | 'part' | 'ready' | 'unsupported' | 'busy'>('check')
  const [pct, setPct] = useState(0)
  const [error, setError] = useState<Key | null>(null)
  useEffect(() => {
    void (async () => {
      if (await llm.isInstalled(info)) return setState('ready')
      // 4GB wale phone 3.6-3.8 batate hain
      if (!(await llm.supported()) || (await llm.ramGb()) < info.minRamGb * 0.88) return setState('unsupported')
      setState((await llm.hasPart(info)) ? 'part' : 'none')
    })()
  }, [info])
  const start = async () => {
    setState('busy')
    setError(null)
    const r = await llm.download(info, setPct)
    setState(r === 'ok' ? 'ready' : 'part')
    if (r !== 'ok') setError(r === 'space' ? 'lowSpace' : 'dlFail')
  }
  return (
    <View style={s.card}>
      <Text style={s.title}>{t('bigAi')}</Text>
      <Text style={s.body}>{t(state === 'unsupported' ? 'unsupported' : 'bigAiNote')}</Text>
      {error && <Notice tone="error">{t(error)}</Notice>}
      {state === 'busy' && <View style={{ gap: 6 }} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: Math.round(pct * 100) }}><View style={s.track}><View style={[s.fill, { width: `${Math.min(100, pct * 100)}%` }]} /></View><Text style={s.body}>{Math.round(pct * 100)}%</Text></View>}
      {(state === 'none' || state === 'part') && <Button title={`${t(state === 'part' ? 'resume' : 'download')} (${Math.round(info.size / 1e6)} MB, ${t('wifi')})`} onPress={start} />}
      {state === 'ready' && <><Text style={[s.body, { color: C.ink, fontWeight: '600' }]}>{t('installed')}</Text><Button kind="danger" title={t('remove')} onPress={() => llm.cleanup(null).then(() => setState('none'))} /></>}
    </View>
  )
}

const s = StyleSheet.create({
  card: { backgroundColor: C.white, borderRadius: 18, borderWidth: 1, borderColor: C.line, padding: 16, gap: 12 },
  title: { fontSize: 17, fontWeight: '700', color: C.text },
  body: { fontSize: 15, lineHeight: 22, color: C.text },
  track: { height: 8, borderRadius: 4, backgroundColor: C.inkSoft, overflow: 'hidden' },
  fill: { height: 8, backgroundColor: C.ink },
})
