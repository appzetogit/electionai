import { useState } from 'react'
import { Alert, Modal, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { boothName } from '../../../shared/answer.ts'
import { sync } from '../net.ts'
import { current, logout, set, useStore } from '../store.ts'
import { type Key, tr } from '../strings.ts'
import { Button, C, Mark, Notice } from '../ui.tsx'
import { BigAi } from './BigAi.tsx'
import { LANGS } from './Login.tsx'

export function Home({ go }: { go: (to: 'Chat' | 'AddMember') => void }) {
  const st = useStore()
  const t = (k: Key) => tr(k, st.lang)
  const inset = useSafeAreaInsets()
  const [loading, setLoading] = useState(false)
  const [offline, setOffline] = useState(false)
  const [langOpen, setLangOpen] = useState(false)
  const cur = current(st)
  if (!cur) return null
  const { me, stale, expired } = cur.profile
  const booth = cur.pack?.booths.find(b => b.no === me.booth)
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
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
        <Text style={{ flex: 1, fontSize: 22, fontWeight: '800', color: C.text }} numberOfLines={2}>{nameOf(me)}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel={`${t('language')}: ${LANGS.find(([l]) => l === st.lang)![1]}`} hitSlop={10} onPress={() => setLangOpen(true)} style={s.pill}><Text style={s.pillText}>{LANGS.find(([l]) => l === st.lang)![1]} ▾</Text></Pressable>
      </View>

      <Pressable accessibilityRole="button" accessibilityLabel={`${t('appName')}. ${t('ask')}`} onPress={() => go('Chat')} android_ripple={{ color: '#ffffff22' }} style={s.hero}>
        <Mark size={56} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={{ color: C.white, fontSize: 22, fontWeight: '800' }}>{t('appName')}</Text>
          <Text style={{ color: C.white, fontSize: 16, fontWeight: '600' }}>{t('ask')}</Text>
          <Text style={{ color: C.logo, fontSize: 14, lineHeight: 20 }}>{t('askNote')}</Text>
        </View>
      </Pressable>

      {offline && <Notice>{t('offlineOk')}</Notice>}
      {(stale || expired) && <Notice><Text style={{ fontSize: 15, lineHeight: 22, color: C.warnText }}>{t(expired ? 'expired' : 'stale')}</Text><Button kind="soft" title={t('relogin')} onPress={() => go('AddMember')} /></Notice>}

      <View style={s.slip}>
        <View style={{ padding: 18, gap: 4 }}>
          <Text style={s.small}>{t('slip')}</Text>
          <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 14 }}>
            <Text style={{ fontSize: 56, lineHeight: 64, fontWeight: '800', color: C.ink }} accessibilityLabel={`${t('booth')} ${me.booth}`}>{me.booth}</Text>
            <View style={{ paddingBottom: 10 }}><Text style={s.big}>{t('booth')}</Text><Text style={s.small}>{t('station')} {booth?.station}</Text></View>
          </View>
          <Text style={{ fontSize: 17, lineHeight: 26, color: C.text }}>{booth ? boothName(booth, st.lang) : ''}</Text>
        </View>
        <View style={s.cut}><View style={[s.hole, { left: -11 }]} /><View style={[s.hole, { right: -11 }]} /></View>
        <View style={{ flexDirection: 'row', padding: 18 }}>
          {([['serial', me.serial ?? '–'], ['part', me.part], ['ward', me.ward]] as const).map(([k, v]) => <View key={k} style={{ flex: 1 }}><Text style={s.small}>{t(k)}</Text><Text style={s.big}>{v}</Text></View>)}
        </View>
        <Text style={[s.small, { paddingHorizontal: 18, paddingBottom: 16 }]}>{t('slipNote')}</Text>
      </View>

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
        {st.profiles.length > 1 && st.profiles.map((p, i) => (
          <Pressable key={p.token} accessibilityRole="button" accessibilityState={{ selected: i === st.active }} onPress={() => set({ active: i })} style={[s.pill, i === st.active && { backgroundColor: C.ink }]}>
            <Text style={[s.pillText, i === st.active && { color: C.white }]}>{nameOf(p.me)}</Text>
          </Pressable>
        ))}
        <Pressable accessibilityRole="button" onPress={() => go('AddMember')} style={[s.pill, { backgroundColor: 'transparent', borderWidth: 1, borderColor: C.line }]}><Text style={s.pillText}>+ {t('addMember')}</Text></Pressable>
      </View>
      {st.syncedAt > 0 && <Text style={s.small}>{t('updated')}: {new Date(st.syncedAt).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</Text>}
      {cur.pack?.llm && <BigAi key={cur.pack.llm.sha256} info={cur.pack.llm} />}
      <Button kind="danger" title={t('logout')} onPress={askLogout} />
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
  slip: { backgroundColor: C.white, borderRadius: 20, borderWidth: 1, borderColor: C.line, overflow: 'hidden' },
  cut: { borderTopWidth: 1.5, borderStyle: 'dashed', borderColor: C.line, marginHorizontal: 0 },
  hole: { position: 'absolute', top: -11, width: 22, height: 22, borderRadius: 11, backgroundColor: C.bg, borderWidth: 1, borderColor: C.line },
  small: { fontSize: 14, lineHeight: 20, color: C.dim },
  big: { fontSize: 20, fontWeight: '700', color: C.text },
  modal: { backgroundColor: C.white, borderRadius: 20, padding: 20, gap: 10 },
  lang: { minHeight: 54, justifyContent: 'center', borderRadius: 14, borderWidth: 1, borderColor: C.line, paddingHorizontal: 18 },
  pill: { minHeight: 44, justifyContent: 'center', borderRadius: 22, backgroundColor: C.inkSoft, paddingHorizontal: 16 },
  pillText: { fontSize: 15, fontWeight: '600', color: C.ink },
})
