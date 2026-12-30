import { useState } from 'react'
import { Alert, Image, Modal, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { sync } from '../net.ts'
import { current, logout, set, useStore } from '../store.ts'
import { type Key, tr } from '../strings.ts'
import { Button, C, Mark, Notice } from '../ui.tsx'
import { BigAi } from './BigAi.tsx'
import { LANGS } from './Login.tsx'

export function Home({ go }: { go: (to: 'Call' | 'Chat' | 'Relogin') => void }) {
  const st = useStore()
  const t = (k: Key) => tr(k, st.lang)
  const inset = useSafeAreaInsets()
  const [loading, setLoading] = useState(false)
  const [offline, setOffline] = useState(false)
  const [langOpen, setLangOpen] = useState(false)
  const cur = current(st)
  if (!cur) return null
  const { me, stale, expired } = cur.profile
  const nameOf = (m: typeof me) => (st.lang === 'hi' ? m.nameHi : m.nameEn)
  const refresh = async () => {
    setLoading(true)
    setOffline(!(await sync()))
    setLoading(false)
  }
  const askLogout = () => Alert.alert(t('logoutAsk'), t('logoutNote'), [{ text: t('cancel'), style: 'cancel' }, { text: t('logout'), style: 'destructive', onPress: logout }], { cancelable: true })
  return (
    <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ padding: 20, gap: 18, paddingTop: inset.top + 16, paddingBottom: inset.bottom + 24 }}
      refreshControl={<RefreshControl refreshing={loading} onRefresh={refresh} colors={[C.ink]} progressViewOffset={inset.top} />}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
        <Text style={{ flex: 1, fontSize: 22, fontWeight: '800', color: C.text }} numberOfLines={2}>{t('appName')}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel={`${t('language')}: ${LANGS.find(([l]) => l === st.lang)![1]}`} hitSlop={10} onPress={() => setLangOpen(true)} style={s.pill}><Text style={s.pillText}>{LANGS.find(([l]) => l === st.lang)![1]} ▾</Text></Pressable>
        <Pressable accessibilityRole="button" hitSlop={10} onPress={askLogout} style={[s.pill, { backgroundColor: '#fbe9e7' }]}><Text style={[s.pillText, { color: C.red }]}>{t('logout')}</Text></Pressable>
      </View>

      {cur.pack && <Pressable accessibilityRole="button" accessibilityLabel={`${t('electionAi')}. ${t('talk')}`} onPress={() => go('Call')} android_ripple={{ color: '#ffffff22' }} style={[s.hero, s.ai]}>
        <View style={s.mic}><Image source={{ uri: 'ic_mic' }} style={{ width: 30, height: 30, tintColor: C.ink }} /></View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={{ color: C.white, fontSize: 22, fontWeight: '800' }}>{t('electionAi')}</Text>
          <Text style={{ color: C.white, fontSize: 16, fontWeight: '600' }}>{t('talk')}</Text>
          <Text style={{ color: C.logo, fontSize: 14, lineHeight: 20 }}>{t('talkNote')}</Text>
        </View>
      </Pressable>}

      <Pressable accessibilityRole="button" accessibilityLabel={`${t('appName')}. ${t('ask')}`} onPress={() => go('Chat')} android_ripple={{ color: '#ffffff22' }} style={s.hero}>
        <Mark size={56} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={{ color: C.white, fontSize: 22, fontWeight: '800' }}>{t('appName')}</Text>
          <Text style={{ color: C.white, fontSize: 16, fontWeight: '600' }}>{t('ask')}</Text>
          <Text style={{ color: C.logo, fontSize: 14, lineHeight: 20 }}>{t('askNote')}</Text>
        </View>
      </Pressable>

      {offline && <Notice>{t('offlineOk')}</Notice>}
      {(stale || expired) && <Notice><Text style={{ fontSize: 15, lineHeight: 22, color: C.warnText }}>{t(expired ? 'expired' : 'stale')}</Text><Button kind="soft" title={t('relogin')} onPress={() => go('Relogin')} /></Notice>}

      {st.profiles.length > 1 && <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
        {st.profiles.map((p, i) => (
          <Pressable key={i} accessibilityRole="button" accessibilityState={{ selected: i === st.active }} onPress={() => set({ active: i })} style={[s.pill, i === st.active && { backgroundColor: C.ink }]}>
            <Text style={[s.pillText, i === st.active && { color: C.white }]}>{nameOf(p.me)}</Text>
          </Pressable>
        ))}
      </View>}
      {st.syncedAt > 0 && <Text style={s.small}>{t('updated')}: {new Date(st.syncedAt).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</Text>}
      {cur.pack?.llm && <BigAi key={cur.pack.llm.sha256} info={cur.pack.llm} />}
      <Text style={s.small}>{t('notOfficial')}</Text>

      <Modal visible={langOpen} transparent animationType="fade" statusBarTranslucent navigationBarTranslucent onRequestClose={() => setLangOpen(false)}>
        <View style={{ flex: 1, justifyContent: 'center', padding: 28 }}>
          <Pressable accessibilityRole="button" accessibilityLabel={t('close')} onPress={() => setLangOpen(false)} style={[StyleSheet.absoluteFill, { backgroundColor: '#011f6799' }]} />
          <View style={s.modal} accessibilityRole="radiogroup">
            <Text style={[s.big, { marginBottom: 4 }]}>{t('language')}</Text>
            {LANGS.map(([l, label]) => {
              const on = l === st.lang
              return (
                <Pressable key={l} accessibilityRole="radio" accessibilityState={{ checked: on }} onPress={() => (set({ lang: l }), setLangOpen(false))} style={[s.lang, on && { backgroundColor: C.ink, borderColor: C.ink }]}>
                  <Text style={{ fontSize: 18, fontWeight: '600', color: on ? C.white : C.text }}>{label}</Text>
                </Pressable>
              )
            })}
          </View>
        </View>
      </Modal>
    </ScrollView>
  )
}

const s = StyleSheet.create({
  hero: { flexDirection: 'row', alignItems: 'center', gap: 16, backgroundColor: C.ink, borderRadius: 20, padding: 20, overflow: 'hidden' },
  ai: { backgroundImage: 'linear-gradient(120deg, #2459d3 0%, #011f67 100%)' },
  mic: { width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center', backgroundColor: C.white },
  small: { fontSize: 14, lineHeight: 20, color: C.dim },
  big: { fontSize: 20, fontWeight: '700', color: C.text },
  modal: { backgroundColor: C.white, borderRadius: 20, padding: 20, gap: 10 },
  lang: { minHeight: 54, justifyContent: 'center', borderRadius: 14, borderWidth: 1, borderColor: C.line, paddingHorizontal: 18 },
  pill: { minHeight: 44, justifyContent: 'center', borderRadius: 22, backgroundColor: C.inkSoft, paddingHorizontal: 16 },
  pillText: { fontSize: 15, fontWeight: '600', color: C.ink },
})
