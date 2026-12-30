import { useState } from 'react'
import { Image, KeyboardAvoidingView, ScrollView, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import type { Lang } from '../../../shared/types.ts'
import { login, NetError } from '../net.ts'
import { set, useStore } from '../store.ts'
import { errKey, type Key, tr } from '../strings.ts'
import { Button, C, Choice, Field, Notice } from '../ui.tsx'

export const LANGS: [Lang, string][] = [['hi', 'हिन्दी'], ['hing', 'Hinglish'], ['en', 'English']]
const digits = (v: string) => v.replace(/[०-९]/g, d => String(d.charCodeAt(0) - 0x966)).replace(/\D/g, '')

/** Pehla login, aur nayi list me record na milne par "Dobara login" (adding), dono yahi screen hai. */
export function Login({ onDone, adding }: { onDone?: () => void; adding?: boolean }) {
  const { lang } = useStore()
  const t = (k: Key) => tr(k, lang)
  const inset = useSafeAreaInsets()
  const [name, setName] = useState('')
  const [epic4, setEpic4] = useState('')
  const [relative, setRelative] = useState('')
  const [askRelative, setAskRelative] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const go = async () => {
    if (name.trim().length < 2 || epic4.length !== 4 || (askRelative && relative.trim().length < 2)) return setError(t('fill'))
    setBusy(true)
    setError('')
    try {
      const r = await login({ name: name.trim(), epic4, ...(askRelative ? { relative: relative.trim() } : {}) })
      if (r === 'need_relative') {
        setAskRelative(true)
        setError(t('needRelative'))
      } else onDone?.()
    } catch (e) {
      setError(t(errKey((e as NetError).code)))
    }
    setBusy(false)
  }

  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1, backgroundColor: C.bg }}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 20, gap: 18, paddingTop: (adding ? 0 : inset.top) + 20, paddingBottom: inset.bottom + 24 }}>
        {!adding && (
          <>
            <View style={{ alignItems: 'center', gap: 10, paddingVertical: 12 }}>
              <Image source={require('../../assets/logo.webp')} accessibilityLabel={t('appName')} style={{ width: 200, height: 200, borderRadius: 28 }} />
              <Text style={{ fontSize: 16, color: C.dim, textAlign: 'center' }}>{t('tagline')}</Text>
            </View>
            <Choice value={lang} options={LANGS} onChange={l => set({ lang: l })} />
          </>
        )}
        <Field label={t('name')} hint={t('nameHint')} value={name} onChangeText={setName} autoCapitalize="words" autoCorrect={false} maxLength={60} />
        <Field label={t('epic4')} hint="1234" value={epic4} onChangeText={v => setEpic4(digits(v))} keyboardType="number-pad" maxLength={4} />
        {askRelative && <Field label={t('relative')} value={relative} onChangeText={setRelative} autoCapitalize="words" autoCorrect={false} maxLength={60} />}
        {!!error && <Notice tone="error">{error}</Notice>}
        <Button title={t('enter')} onPress={go} busy={busy} />
        {!adding && <Text style={{ fontSize: 13, lineHeight: 19, color: C.dim, textAlign: 'center' }}>{t('notOfficial')}</Text>}
      </ScrollView>
    </KeyboardAvoidingView>
  )
}
