import { Alert, Badge, Button, FileButton, Group, List, Paper, SimpleGrid, Table, Text } from '@mantine/core'
import { modals } from '@mantine/modals'
import { IconUpload } from '@tabler/icons-react'
import { useState } from 'react'
import { act, api, dt, fail, nf, useGet } from '../api.ts'
import { Page, useMe } from '../App.tsx'

interface Summary { wards: number[]; total: number; booths: number; added: number; removed: number; kept: number; errorCount: number; errors: string[]; warnings: Record<string, number> }
interface Up { id: number; filename: string; status: 'preview' | 'applied' | 'old'; summary: Summary; created: number }

export function Upload() {
  const me = useMe()
  const { data, reload } = useGet<Up[]>('uploads')
  const [preview, setPreview] = useState<{ id: number; summary: Summary } | null>(null)
  const [busy, setBusy] = useState(false)

  const pick = async (file: File | null) => {
    if (!file) return
    setBusy(true)
    const f = new FormData()
    f.append('file', file)
    try {
      setPreview(await api('POST', 'uploads', f))
    } catch (e) {
      fail(e)
    }
    setBusy(false)
    reload()
  }
  const apply = async (id: number) => {
    setBusy(true)
    if (await act(() => api('POST', `uploads/${id}/apply`), 'Data badal gaya. AI ki training shuru ho gayi hai.')) setPreview(null)
    setBusy(false)
    reload()
    me.reload()
  }
  const s = preview?.summary
  return (
    <Page title="Excel upload" about="File chunne par pehle jaanch hoti hai. Data tabhi badalta hai jab aap Lagayein dabate hain. File me jo ward hain, sirf unka data badlega."
      action={<FileButton onChange={pick} accept=".xlsx">{p => <Button {...p} loading={busy} leftSection={<IconUpload size={16} />}>Excel chunein</Button>}</FileButton>}>
      {s && preview && (
        <Paper withBorder p="lg">
          <Text fw={600} mb="md">Ward {s.wards.join(', ')} ki jaanch</Text>
          <SimpleGrid cols={{ base: 2, sm: 5 }} mb="md">
            {([['Kul voters', s.total], ['Booths', s.booths], ['Naye', s.added], ['Hatenge', s.removed], ['Galat rows', s.errorCount]] as const).map(([l, n]) => <div key={l}><Text size="sm" c="dimmed">{l}</Text><Text fz={24} fw={650}>{nf(n)}</Text></div>)}
          </SimpleGrid>
          {Object.keys(s.warnings).length > 0 && <Alert color="yellow" title="Adhoori jaankari (yeh voters bhi jud jayenge)" mb="md"><List size="sm">{Object.entries(s.warnings).map(([k, n]) => <List.Item key={k}>{k}: {nf(n)}</List.Item>)}</List></Alert>}
          {s.errorCount > 0 && <Alert color="red" title={`${nf(s.errorCount)} rows chhod di jayengi`} mb="md"><List size="sm">{s.errors.map(e => <List.Item key={e}>{e}</List.Item>)}</List></Alert>}
          <Group><Button loading={busy} onClick={() => apply(preview.id)}>Lagayein</Button><Button variant="subtle" disabled={busy} onClick={() => setPreview(null)}>Rehne dein</Button>{busy && <Text size="sm" c="dimmed">Data MongoDB me ja raha hai. 20-30 second lagte hain, page band na karein.</Text>}</Group>
        </Paper>
      )}
      <Text fw={600}>Pichli uploads</Text>
      <Table withTableBorder>
        <Table.Thead><Table.Tr><Table.Th>File</Table.Th><Table.Th>Kab</Table.Th><Table.Th>Ward</Table.Th><Table.Th ta="right">Voters</Table.Th><Table.Th /></Table.Tr></Table.Thead>
        <Table.Tbody>{data?.map(u => (
          <Table.Tr key={u.id}><Table.Td>{u.filename}</Table.Td><Table.Td>{dt(u.created)}</Table.Td><Table.Td>{u.summary.wards.join(', ')}</Table.Td><Table.Td ta="right">{nf(u.summary.total)}</Table.Td>
            <Table.Td ta="right">{u.status === 'applied' ? <Badge color="teal" variant="light">Abhi laga hai</Badge> : <Button size="xs" variant="light" disabled={busy} onClick={() => modals.openConfirmModal({ title: 'Yeh file lagani hai?', children: <Text size="sm">Ward {u.summary.wards.join(', ')} ka maujooda data is file se badal jayega.</Text>, onConfirm: () => apply(u.id) })}>Yeh lagayein</Button>}</Table.Td></Table.Tr>
        ))}</Table.Tbody>
      </Table>
      {data?.length === 0 && <Text c="dimmed">Abhi koi file upload nahi hui.</Text>}
    </Page>
  )
}
