import { useEffect, useRef, useState } from 'react'
import { ActivityIndicator, FlatList, Keyboard, KeyboardAvoidingView, Pressable, StyleSheet, Text, TextInput, View } from 'react-native'
import { useHeaderHeight } from '@react-navigation/elements'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { answer, type Reply } from '../../../shared/answer.ts'
import type { Lang } from '../../../shared/types.ts'
import * as llm from '../llm.ts'
import { current, enqueue, useStore } from '../store.ts'
import { type Key, tr } from '../strings.ts'
import { C } from '../ui.tsx'

interface Msg { id: number; mine: boolean; text: string; q?: string; reply?: Reply; ai?: string; disliked?: boolean; thinking?: boolean }

export function Chat() {
  const st = useStore()
  const t = (k: Key, l: Lang = st.lang) => tr(k, l)
  const inset = useSafeAreaInsets()
  const header = useHeaderHeight()
  const cur = current(st)
  const next = useRef(1)
  const prev = useRef<{ intent: string } | null>(null)
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [keys, setKeys] = useState(false)
  const [msgs, setMsgs] = useState<Msg[]>(() => {
    if (!cur?.pack) return []
    const hello = answer({ hi: 'नमस्ते', hing: 'namaste', en: 'hello' }[st.lang], cur.pack, cur.profile.me, null, st.lang)
    return [{ id: 0, mine: false, text: hello.text, reply: hello }]
  })
  // Screen se bahar jaate hi LLM ki memory chhodo
  useEffect(() => () => void llm.release(), [])
  // Keyboard khula ho to neeche ke system buttons ki jagah chhodna faltu khaali patti banata hai
  useEffect(() => {
    const on = [Keyboard.addListener('keyboardDidShow', () => setKeys(true)), Keyboard.addListener('keyboardDidHide', () => setKeys(false))]
    return () => on.forEach(x => x.remove())
  }, [])
  if (!cur?.pack) return null
  const { pack, profile: { me } } = cur

  const send = async (raw: string) => {
    const q = raw.trim()
    if (!q || busy) return
    setText('')
    const reply = answer(q, pack, me, prev.current, st.lang)
    prev.current = reply
    const id = next.current
    next.current += 2
    const mine: Msg = { id, mine: true, text: q }
    const show = (m: Partial<Msg>) => setMsgs(l => [{ id: id + 1, mine: false, text: reply.text, q, reply, ...m }, ...l.filter(x => x.id !== id + 1)])
    setMsgs(l => [mine, ...l])
    if (reply.understood) return show({})
    if (pack.llm && (await llm.isInstalled(pack.llm))) {
      setBusy(true)
      show({ text: t('thinking', reply.lang), thinking: true, reply: undefined })
      const ai = await llm.pick(pack.llm, q, reply.suggestions).catch(() => null)
      setBusy(false)
      if (ai) {
        const r = answer(ai, pack, me, null, reply.lang)
        prev.current = r
        show({ text: r.text, ai, reply: { ...r, suggestions: reply.suggestions.filter(x => x !== ai) } })
      } else show({})
    } else show({})
    enqueue({ text: q, lang: reply.lang, intent: 'unknown', confidence: reply.confidence, disliked: false })
  }
  const dislike = (m: Msg) => {
    setMsgs(l => l.map(x => (x.id === m.id ? { ...x, disliked: true } : x)))
    if (m.q && m.reply) enqueue({ text: m.q, lang: m.reply.lang, intent: m.reply.intent, confidence: m.reply.confidence, disliked: true })
  }

  return (
    <KeyboardAvoidingView behavior="padding" keyboardVerticalOffset={header} style={{ flex: 1, backgroundColor: C.bg }}>
      <FlatList inverted data={msgs} keyExtractor={m => String(m.id)} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, gap: 12 }}
        renderItem={({ item: m, index }) => (
          <View style={{ alignItems: m.mine ? 'flex-end' : 'flex-start', gap: 8 }}>
            <View style={[s.bubble, m.mine ? s.mine : s.theirs]} accessibilityLiveRegion={index === 0 && !m.mine ? 'polite' : 'none'}>
              {m.thinking && <ActivityIndicator color={C.ink} />}
              {m.ai && <Text style={s.note}>{t('aiNote', m.reply?.lang)} “{m.ai}”</Text>}
              <Text selectable style={{ fontSize: 17, lineHeight: 26, color: m.mine ? C.white : C.text }}>{m.text}</Text>
            </View>
            {index === 0 && !!m.reply?.suggestions.length && (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {m.reply.suggestions.slice(0, 3).map(q => <Pressable key={q} accessibilityRole="button" onPress={() => send(q)} style={s.chip}><Text style={{ color: C.ink, fontSize: 15, fontWeight: '600' }}>{q}</Text></Pressable>)}
              </View>
            )}
            {!m.mine && m.q && m.reply?.understood && (
              <Pressable accessibilityRole="button" hitSlop={8} disabled={m.disliked} onPress={() => dislike(m)}><Text style={s.note}>{m.disliked ? t('noted') : t('wrong')}</Text></Pressable>
            )}
          </View>
        )} />
      <View style={[s.bar, { paddingBottom: keys ? 10 : Math.max(inset.bottom, 10) }]}>
        <TextInput accessibilityLabel={t('ask')} value={text} onChangeText={setText} placeholder={t('chatHint')} placeholderTextColor={C.hint} style={s.input} multiline maxLength={300} submitBehavior="submit" returnKeyType="send" onSubmitEditing={() => send(text)} />
        <Pressable accessibilityRole="button" accessibilityState={{ disabled: !text.trim() || busy }} disabled={!text.trim() || busy} onPress={() => send(text)} style={[s.send, (!text.trim() || busy) && { opacity: 0.5 }]}><Text style={{ color: C.white, fontSize: 16, fontWeight: '700' }}>{t('send')}</Text></Pressable>
      </View>
    </KeyboardAvoidingView>
  )
}

const s = StyleSheet.create({
  bubble: { maxWidth: '88%', borderRadius: 18, paddingHorizontal: 16, paddingVertical: 11, gap: 6 },
  mine: { backgroundColor: C.ink, borderBottomRightRadius: 5 },
  theirs: { backgroundColor: C.white, borderBottomLeftRadius: 5, borderWidth: 1, borderColor: C.line },
  chip: { minHeight: 44, justifyContent: 'center', borderRadius: 22, paddingHorizontal: 15, backgroundColor: C.inkSoft },
  note: { fontSize: 13, lineHeight: 18, color: C.dim },
  bar: { flexDirection: 'row', alignItems: 'flex-end', gap: 10, paddingHorizontal: 12, paddingTop: 10, backgroundColor: C.white, borderTopWidth: 1, borderColor: C.line },
  input: { flex: 1, minHeight: 48, maxHeight: 130, borderRadius: 24, borderWidth: 1, borderColor: C.line, paddingHorizontal: 18, paddingVertical: 11, fontSize: 17, color: C.text, backgroundColor: C.bg },
  send: { minHeight: 48, borderRadius: 24, paddingHorizontal: 18, justifyContent: 'center', backgroundColor: C.ink },
})
