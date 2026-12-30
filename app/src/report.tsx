import { useState } from 'react'
import { NativeModules, Text, View } from 'react-native'
import RNBU from 'react-native-blob-util'
import type { Slice } from '../../shared/answer.ts'
import { buildReport, type ReportDoc } from '../../shared/report.ts'
import type { Lang, WardPack } from '../../shared/types.ts'
import { tr } from './strings.ts'
import { Button, C } from './ui.tsx'

const native = NativeModules.Report as { pdf(d: ReportDoc): Promise<string>; share(path: string): Promise<void> }

/** PDF button dabane par hi banti hai, isliye list badal chuki ho to bhi ginti taazi rehti hai */
export function ReportButtons({ slice, pack, lang, dark }: { slice: Slice; pack: WardPack; lang: Lang; dark?: boolean }) {
  const [busy, setBusy] = useState<'open' | 'send' | null>(null)
  const [failed, setFailed] = useState(false)
  const go = async (what: 'open' | 'send') => {
    setBusy(what)
    setFailed(false)
    try {
      const path = await native.pdf(buildReport(pack, slice, lang, new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })))
      // PDF kholne wali app na ho to bhejne ka raasta to khule
      if (what === 'open') await RNBU.open.file(path, { mime: 'application/pdf' }).catch(() => native.share(path))
      else await native.share(path)
    } catch {
      setFailed(true)
    }
    setBusy(null)
  }
  return (
    <View style={{ gap: 8, alignSelf: 'stretch' }}>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <View style={{ flex: 1 }}><Button kind="soft" title={tr('reportOpen', lang)} busy={busy === 'open'} disabled={!!busy} onPress={() => go('open')} /></View>
        <View style={{ flex: 1 }}><Button kind="soft" title={tr('reportSend', lang)} busy={busy === 'send'} disabled={!!busy} onPress={() => go('send')} /></View>
      </View>
      {failed && <Text accessibilityLiveRegion="polite" style={{ fontSize: 14, lineHeight: 20, color: dark ? C.white : C.red }}>{tr('reportFail', lang)}</Text>}
    </View>
  )
}
