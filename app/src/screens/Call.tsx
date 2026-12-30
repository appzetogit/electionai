import { useEffect, useRef, useState } from 'react'
import { Alert, Animated, AppState, DeviceEventEmitter, Image, Linking, NativeModules, PermissionsAndroid, Pressable, ScrollView, StatusBar, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { answer, type Reply } from '../../../shared/answer.ts'
import { heard } from '../../../shared/normalize.ts'
import { command, grammar, speakable } from '../../../shared/speech.ts'
import seed from '../../../training/seed.json'
import { ask, type Asked } from '../ask.ts'
import * as llm from '../llm.ts'
import { ReportButtons } from '../report.tsx'
import { current, useStore } from '../store.ts'
import { type Key, tr } from '../strings.ts'
import { Button, C, Mark } from '../ui.tsx'

const voice = NativeModules.Voice as {
  open(phrases: string): Promise<void>
  close(): Promise<void>
  stop(): Promise<void>
  speak(text: string, lang: string): Promise<void>
  installVoice(): Promise<void>
  /** null = beech me roka gaya */
  listen(lang: string): Promise<{ text: string; offline: boolean } | null>
}
const MIC = PermissionsAndroid.PERMISSIONS.RECORD_AUDIO
const wait = (ms: number) => new Promise<void>(r => setTimeout(() => r(), ms))

/** Phone call jaisi baatcheet: bolo -> suno -> jawab -> phir suno. "Boliye" kabhi bhi beech me rok kar sunna shuru karta hai. */
export function Call({ leave }: { leave: (to: 'Home' | 'Chat') => void }) {
  const st = useStore()
  const t = (k: Key) => tr(k, st.lang)
  const inset = useSafeAreaInsets()
  const cur = current(st)
  const [phase, setPhase] = useState<'speak' | 'open' | 'listen' | 'think' | 'idle'>('idle')
  const [asked, setAsked] = useState('')
  const [shown, setShown] = useState<Asked | null>(null)
  const [note, setNote] = useState<Key | null>(null)
  const [secs, setSecs] = useState(0)
  /** Har nayi baatcheet ka number. Badla to purani apne aap ruk jati hai. */
  const run = useRef(0)
  const open = useRef(true)
  const prev = useRef<Reply | null>(null)
  const last = useRef<Asked | null>(null)
  const lang = st.lang === 'en' ? 'en' : 'hi'

  const pause = () => {
    run.current++
    setPhase('idle')
    void voice.stop()
  }

  /** 'greet': namaste se shuru. 'listen': seedha suno. Baaki: sujhav dabaya, usi ka jawab do. */
  const talk = async (start: 'greet' | 'listen' | { q: string }) => {
    if (!cur?.pack) return
    if (!(await micAllowed(t))) return open.current && setNote('micDenied')
    if (!open.current) return
    const { pack, profile: { me } } = cur
    const id = ++run.current
    const live = () => id === run.current
    const say = async (a: Asked) => {
      last.current = a
      setShown(a)
      setPhase('speak')
      try {
        await voice.speak(speakable(a.aloud, lang), lang)
      } catch {
        if (!live()) return
        setNote('noVoice')
        await wait(1500) // bina awaaz ke bhi padhne ka waqt mile
      }
    }
    setNote(null)
    let given = typeof start === 'object' ? start.q : ''
    if (start === 'greet') {
      setSecs(0)
      const hello = (l: typeof st.lang) => answer({ hi: 'नमस्ते', hing: 'namaste', en: 'hello' }[l], pack, me, null, l, l)
      await say({ reply: hello(st.lang), aloud: hello(lang).text })
    }
    // 2 baar chuppi ya 3 baar na samjhi baat (jaise kamre ka shor) ke baad mic khula nahi chhodna
    for (let quiet = 0, lost = 0; live() && lost < 3; ) {
      let q = given
      given = ''
      if (!q) {
        setPhase('open') // 'listen' tab, jab mic sach me khul jaye (voiceReady)
        let h
        try {
          h = await voice.listen(lang)
        } catch (e) {
          if (live()) setNote((e as { code?: string }).code === 'mic' ? 'micBusy' : 'noEars')
          break
        }
        if (!live()) return
        if (!h?.text) {
          if (++quiet < 2) continue
          setNote('quiet')
          break
        }
        setNote(h.offline && lang === 'en' ? 'offlineHindi' : null)
        q = heard(h.text)
      }
      quiet = 0
      setAsked(q)
      const order = command(q)
      if (order === 'end') return leave('Home')
      if (order === 'repeat' && last.current) {
        await say(last.current)
        continue
      }
      setPhase('think')
      const a = await ask(q, { pack, me }, prev.current, st.lang, { voice: true })
      if (!live()) return
      // Ek baat galat suni to "report bana doon?" wala sawal khatam nahi hona chahiye
      if (a.reply.understood) prev.current = a.reply
      lost = a.reply.understood ? 0 : lost + 1
      await say(a)
    }
    if (live()) setPhase('idle')
  }

  useEffect(() => {
    open.current = true
    void voice.open(grammar([...Object.values(seed).flat(), ...(cur?.pack?.faqs ?? []).flatMap(f => f.questions), ...(cur?.pack?.booths ?? []).map(b => b.nameHi)]))
    void talk('greet')
    const ready = DeviceEventEmitter.addListener('voiceReady', () => setPhase(p => (p === 'open' ? 'listen' : p)))
    const clock = setInterval(() => setSecs(s => s + 1), 1000)
    // App peeche gayi: mic turant band. Mic ki ijazat ka dialog bhi yahan aata hai, par tab baatcheet shuru nahi hui hoti.
    const sub = AppState.addEventListener('change', s => s === 'background' && pause())
    return () => {
      open.current = false
      run.current++
      clearInterval(clock)
      sub.remove()
      ready.remove()
      void voice.close()
      void llm.release()
    }
    // Sirf screen khulne par ek baar
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  if (!cur?.pack) return null
  const status: Key = phase === 'speak' ? 'speaking' : phase === 'open' ? 'opening' : phase === 'listen' ? 'listening' : phase === 'think' ? 'thinking' : 'tapSpeak'
  return (
    <View style={[s.screen, { paddingTop: inset.top + 16, paddingBottom: inset.bottom + 16 }]}>
      <StatusBar barStyle="light-content" />
      <Text style={s.clock} accessible={false}>{`${String(Math.floor(secs / 60)).padStart(2, '0')}:${String(secs % 60).padStart(2, '0')}`}</Text>
      <Face on={phase === 'listen'} />
      <Text style={s.name} accessibilityRole="header">{t('electionAi')}</Text>
      <Text style={s.status}>{t(status)}</Text>

      <ScrollView style={{ flex: 1, alignSelf: 'stretch' }} contentContainerStyle={{ gap: 14, paddingVertical: 16 }}>
        {!!asked && <Text style={s.asked}>“{asked}”</Text>}
        {shown && <View style={s.card}>
          {shown.ai && <Text style={[s.text, { fontSize: 14 }]}>{t('aiNote')} “{shown.ai}”</Text>}
          <Text style={s.text}>{shown.reply.text}</Text>
          {shown.reply.report && <ReportButtons slice={shown.reply.report} pack={cur.pack} lang={st.lang} dark />}
          {(!shown.reply.understood || shown.reply.slice) && shown.reply.suggestions.slice(0, 3).map(q => <Button key={q} kind="soft" title={q} onPress={() => void talk({ q })} />)}
        </View>}
        {note && <View style={s.card} accessibilityLiveRegion="polite">
          <Text style={s.text}>{t(note)}</Text>
          {note === 'micDenied' && <Button kind="soft" title={t('settings')} onPress={() => void Linking.openSettings()} />}
          {note === 'noVoice' && <Button kind="soft" title={t('getVoice')} onPress={() => void voice.installVoice().catch(() => {})} />}
        </View>}
      </ScrollView>

      <View style={s.keys}>
        <Key icon="ic_chat" label={t('chat')} onPress={() => leave('Chat')} />
        <Key icon="ic_call_end" label={t('endCall')} onPress={() => leave('Home')} big />
        <Key icon="ic_mic" label={t('speakNow')} onPress={() => void talk('listen')} on={phase === 'listen'} />
      </View>
    </View>
  )
}

/** Pehli baar system ke dialog se pehle bataate hain ki awaaz kahan jati hai */
async function micAllowed(t: (k: Key) => string): Promise<boolean> {
  if (await PermissionsAndroid.check(MIC)) return true
  const go = await new Promise<boolean>(r => Alert.alert(t('micAsk'), t('micNote'), [{ text: t('cancel'), style: 'cancel', onPress: () => r(false) }, { text: t('enter'), onPress: () => r(true) }], { cancelable: false }))
  return go && (await PermissionsAndroid.request(MIC)) === PermissionsAndroid.RESULTS.GRANTED
}

/** Sunte waqt ghera dhadakta hai, taaki pata chale ki ab bolna hai */
function Face({ on }: { on: boolean }) {
  const [beat] = useState(() => new Animated.Value(0))
  useEffect(() => {
    if (!on) return beat.setValue(0)
    const loop = Animated.loop(Animated.timing(beat, { toValue: 1, duration: 1300, useNativeDriver: true }))
    loop.start()
    return () => loop.stop()
  }, [on, beat])
  return (
    <View style={s.face}>
      <Animated.View style={[s.ring, { opacity: beat.interpolate({ inputRange: [0, 0.1, 1], outputRange: [0, 0.55, 0] }), transform: [{ scale: beat.interpolate({ inputRange: [0, 1], outputRange: [1, 1.45] }) }] }]} />
      <View style={s.disc}><Mark size={76} /></View>
    </View>
  )
}

function Key({ icon, label, onPress, big, on }: { icon: string; label: string; onPress: () => void; big?: boolean; on?: boolean }) {
  const size = big ? 80 : 64
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} hitSlop={8} onPress={onPress} style={s.key}>
      <View style={[{ width: size, height: size, borderRadius: size / 2 }, s.dot, big && { backgroundColor: '#d92d20' }, on && { backgroundColor: C.logo }]}>
        <Image source={{ uri: icon }} style={{ width: size * 0.45, height: size * 0.45, tintColor: on ? C.ink : C.white }} />
      </View>
      <Text style={s.keyText}>{label}</Text>
    </Pressable>
  )
}

const s = StyleSheet.create({
  screen: { flex: 1, alignItems: 'center', paddingHorizontal: 22, backgroundColor: C.ink, backgroundImage: 'linear-gradient(180deg, #1a4bb8 0%, #011f67 55%, #000f38 100%)' },
  clock: { fontSize: 16, fontWeight: '600', color: C.logo, fontVariant: ['tabular-nums'] },
  face: { width: 132, height: 132, marginTop: 26, marginBottom: 16, alignItems: 'center', justifyContent: 'center' },
  ring: { position: 'absolute', width: 132, height: 132, borderRadius: 66, backgroundColor: C.logo },
  disc: { width: 132, height: 132, borderRadius: 66, backgroundColor: C.white, alignItems: 'center', justifyContent: 'center' },
  name: { fontSize: 26, fontWeight: '800', color: C.white },
  status: { marginTop: 4, fontSize: 16, lineHeight: 24, fontWeight: '600', color: C.logo },
  asked: { fontSize: 18, lineHeight: 27, color: C.white, textAlign: 'center' },
  card: { gap: 14, borderRadius: 18, padding: 18, backgroundColor: '#ffffff24' },
  text: { fontSize: 18, lineHeight: 28, color: C.white, textAlign: 'center' },
  keys: { alignSelf: 'stretch', flexDirection: 'row', alignItems: 'flex-end', paddingTop: 12 },
  key: { flex: 1, alignItems: 'center', gap: 8 },
  dot: { alignItems: 'center', justifyContent: 'center', backgroundColor: '#ffffff33' },
  keyText: { fontSize: 15, lineHeight: 22, color: C.white, textAlign: 'center' },
})
