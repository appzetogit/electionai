import type { ReactNode } from 'react'
import { ActivityIndicator, Image, Pressable, StyleSheet, Text, TextInput, type TextInputProps, View } from 'react-native'

// Logo ka gehra neela, aur usi ke halke rang
export const C = { ink: '#011f67', inkSoft: '#e1ebfd', text: '#101a33', dim: '#55607a', line: '#d3def1', bg: '#f5f8fe', logo: '#caddfb', hint: '#7c879f', white: '#ffffff', red: '#b3261e', warn: '#fff3d6', warnText: '#6b4700' }

export function Button({ title, onPress, busy, kind = 'main', disabled }: { title: string; onPress: () => void; busy?: boolean; kind?: 'main' | 'soft' | 'danger'; disabled?: boolean }) {
  const off = busy || disabled
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ disabled: !!off, busy: !!busy }} disabled={off} onPress={onPress} android_ripple={{ color: '#ffffff33' }}
      style={[s.btn, kind === 'soft' && { backgroundColor: C.inkSoft }, kind === 'danger' && { backgroundColor: 'transparent' }, off && { opacity: 0.55 }]}>
      {busy ? <ActivityIndicator color={kind === 'main' ? C.white : C.ink} /> : <Text style={[s.btnText, kind === 'soft' && { color: C.ink }, kind === 'danger' && { color: C.red }]}>{title}</Text>}
    </Pressable>
  )
}

export function Field({ label, hint, ...p }: { label: string; hint?: string } & TextInputProps) {
  return (
    <View style={{ gap: 6 }}>
      <Text style={s.label}>{label}</Text>
      <TextInput accessibilityLabel={label} placeholder={hint} placeholderTextColor={C.hint} style={s.input} {...p} />
    </View>
  )
}

export function Choice<T extends string>({ value, options, onChange }: { value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <View style={s.choice} accessibilityRole="radiogroup">
      {options.map(([v, label]) => (
        <Pressable key={v} accessibilityRole="radio" accessibilityState={{ checked: v === value }} onPress={() => onChange(v)} style={[s.choiceItem, v === value && { backgroundColor: C.ink }]}>
          <Text style={{ fontSize: 15, fontWeight: '600', color: v === value ? C.white : C.dim }}>{label}</Text>
        </Pressable>
      ))}
    </View>
  )
}

export const Notice = ({ children, tone = 'warn' }: { children: ReactNode; tone?: 'warn' | 'error' }) => (
  <View accessibilityLiveRegion="polite" style={[s.notice, tone === 'error' && { backgroundColor: '#fbe9e7' }]}>
    {typeof children === 'string' ? <Text style={{ fontSize: 15, lineHeight: 22, color: tone === 'error' ? C.red : C.warnText }}>{children}</Text> : children}
  </View>
)

export const Mark = ({ size }: { size: number }) => <Image source={require('../assets/mark.webp')} accessible={false} style={{ width: size, height: size, borderRadius: size / 4 }} />

const s = StyleSheet.create({
  btn: { minHeight: 52, borderRadius: 14, backgroundColor: C.ink, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 20, overflow: 'hidden' },
  btnText: { color: C.white, fontSize: 17, fontWeight: '700' },
  label: { fontSize: 15, fontWeight: '600', color: C.text },
  input: { minHeight: 52, borderWidth: 1, borderColor: C.line, borderRadius: 14, paddingHorizontal: 16, fontSize: 17, color: C.text, backgroundColor: C.white },
  choice: { flexDirection: 'row', backgroundColor: C.white, borderRadius: 14, borderWidth: 1, borderColor: C.line, padding: 4 },
  choiceItem: { flex: 1, minHeight: 44, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  notice: { backgroundColor: C.warn, borderRadius: 14, padding: 14, gap: 10 },
})
