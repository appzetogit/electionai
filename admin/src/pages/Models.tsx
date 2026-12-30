import { Alert, Badge, Button, Collapse, Group, List, NumberInput, Paper, Select, Stack, Table, Text, TextInput } from '@mantine/core'
import { modals } from '@mantine/modals'
import { useState } from 'react'
import { act, api, dt, fail, nf, pct, type Training, useGet } from '../api.ts'
import { Page, useMe } from '../App.tsx'

interface Llm { name: string; url: string; sha256: string; size: number; minRamGb: number }
interface Row { id: number; status: 'active' | 'old' | 'rejected'; accuracy: number; old_accuracy: number | null; examples: number; tested: number; wrong: { text: string; label: string; got: string }[]; reason: string; created: number }

export function Models() {
  const { data, error, reload } = useGet<{ training: Training; llm: Llm | null; rows: Row[] }>('models', 3000)
  const [open, setOpen] = useState<number | null>(null)
  const { intents } = useMe()
  const label = (l: string) => intents[l] ?? l
  const t = data?.training
  return (
    <Page title="AI models" about="Excel, FAQ ya sikhaye hue sawal badalte hi naya version banta hai. Naya version purane se kharab nikle to publish nahi hota."
      action={<Button loading={t?.running} onClick={() => act(() => api('POST', 'models/train'), 'Training shuru').then(reload)}>Abhi train karein</Button>}>
      {error && <Alert color="red">{error}</Alert>}
      {t?.error && <Alert color="red" title="Pichli training fail hui">{t.error}</Alert>}
      {t && (t.running || t.pending) && <Alert>Training chal rahi hai{t.pending ? `: ${t.pending}` : ''}. App purane version se chalti rahegi.</Alert>}
      <TryBox />
      <Table withTableBorder>
        <Table.Thead><Table.Tr><Table.Th>Version</Table.Th><Table.Th>Kyun bana</Table.Th><Table.Th>Kab</Table.Th><Table.Th ta="right">Accuracy</Table.Th><Table.Th ta="right">Sikhne ke sawal</Table.Th><Table.Th /></Table.Tr></Table.Thead>
        <Table.Tbody>{data?.rows.map(m => [
          <Table.Tr key={m.id}>
            <Table.Td>{m.id} {m.status === 'active' ? <Badge color="teal" variant="light">Chal raha hai</Badge> : m.status === 'rejected' ? <Badge color="red" variant="light">Publish nahi hua</Badge> : null}</Table.Td>
            <Table.Td>{m.reason}</Table.Td><Table.Td>{dt(m.created)}</Table.Td>
            <Table.Td ta="right">{pct(m.accuracy)}{m.old_accuracy != null && <Text size="xs" c="dimmed">purana: {pct(m.old_accuracy)}</Text>}</Table.Td>
            <Table.Td ta="right">{nf(m.examples)}</Table.Td>
            <Table.Td><Group gap="xs" justify="flex-end">
              <Button size="xs" variant="subtle" onClick={() => setOpen(open === m.id ? null : m.id)}>{m.wrong.length}/{m.tested} galat</Button>
              {m.status !== 'active' && <Button size="xs" variant="light" onClick={() => modals.openConfirmModal({ title: `Version ${m.id} chalana hai?`, children: <Text size="sm">Sabhi phones agli baar online aane par yeh version lenge.</Text>, onConfirm: () => act(() => api('POST', `models/${m.id}/activate`), `Version ${m.id} chalu`).then(reload) })}>Yeh chalayein</Button>}
            </Group></Table.Td>
          </Table.Tr>,
          open === m.id && <Table.Tr key={`${m.id}w`}><Table.Td colSpan={6}><Collapse expanded><List size="sm">{m.wrong.map(w => <List.Item key={w.text}>"{w.text}": hona tha <b>{label(w.label)}</b>, samjha <b>{label(w.got)}</b></List.Item>)}</List></Collapse></Table.Td></Table.Tr>,
        ])}</Table.Tbody>
      </Table>
      {data && <LlmBox key={data.llm?.sha256 ?? 'none'} llm={data.llm} reload={reload} />}
    </Page>
  )
}

function TryBox() {
  const { wards } = useMe()
  const [ward, setWard] = useState<string | null>(String(wards[0] ?? ''))
  const [text, setText] = useState('')
  const [r, setR] = useState<{ text: string; intent: string; confidence: number; understood: boolean } | null>(null)
  return (
    <Paper withBorder p="md" component="form" onSubmit={e => {
      e.preventDefault()
      api<typeof r>('POST', 'try', { text, ward: Number(ward) }).then(setR, fail)
    }}>
      <Text fw={600} mb="xs">AI se pooch kar dekhein</Text>
      <Group align="flex-end"><TextInput flex={1} aria-label="Sawal" placeholder="mera booth kahan hai" value={text} onChange={e => setText(e.currentTarget.value)} />
        {wards.length > 1 && <Select w={110} aria-label="Ward" data={wards.map(String)} value={ward} onChange={setWard} />}<Button type="submit" variant="light" disabled={!text.trim()}>Poochein</Button></Group>
      {r && <Stack gap={4} mt="md"><Text style={{ whiteSpace: 'pre-line' }}>{r.text}</Text><Text size="xs" c="dimmed">{r.understood ? r.intent : 'samajh nahi aaya'} · bharosa {pct(r.confidence)} · demo voter ke saath</Text></Stack>}
    </Paper>
  )
}

function LlmBox({ llm, reload }: { llm: Llm | null; reload: () => void }) {
  const [f, setF] = useState<Llm>(llm ?? { name: '', url: '', sha256: '', size: 0, minRamGb: 4 })
  const save = (v: Llm | null, m: string) => act(() => api('PUT', 'llm', { llm: v }), m).then(reload)
  return (
    <Paper withBorder p="md">
      <Group justify="space-between"><Text fw={600}>Badi AI (LLM), optional download</Text>{llm ? <Badge color="teal" variant="light">Chalu: {llm.name}</Badge> : <Badge color="gray" variant="light">Band</Badge>}</Group>
      <Text size="sm" c="dimmed" mb="md">Chhota model sawal na samjhe tab yeh chunti hai ki user kya pooch raha hai. Jawab khud nahi likhti, isliye galat jaankari nahi bana sakti. User apni marzi se ek baar download karta hai. Fine-tuning ka tareeka training/README.md me hai.</Text>
      <Stack>
        <Group grow><TextInput label="Naam" value={f.name} onChange={e => setF({ ...f, name: e.currentTarget.value })} /><NumberInput label="Kam se kam RAM (GB)" min={2} max={24} value={f.minRamGb} onChange={v => setF({ ...f, minRamGb: Number(v) })} /></Group>
        <TextInput label=".gguf file ka link" placeholder="https://huggingface.co/..." value={f.url} onChange={e => setF({ ...f, url: e.currentTarget.value })} />
        <Group grow><TextInput label="SHA256" description="Hugging Face par file ke page par milta hai" value={f.sha256} onChange={e => setF({ ...f, sha256: e.currentTarget.value })} /><NumberInput label="Size (bytes)" description="Usi page par" min={0} value={f.size} onChange={v => setF({ ...f, size: Number(v) })} /></Group>
        <Group><Button onClick={() => save(f, 'LLM save hua')}>Save</Button>{llm && <Button variant="subtle" color="red" onClick={() => save(null, 'LLM band')}>Band karein</Button>}
          <Button component="a" href="/api/admin/training/export" variant="light" ml="auto">Training data export</Button></Group>
      </Stack>
    </Paper>
  )
}
