import { Alert, Button, Group, Modal, NumberInput, Stack, Table, Text, Textarea, TextInput } from '@mantine/core'
import { modals } from '@mantine/modals'
import { IconPlus } from '@tabler/icons-react'
import { useState } from 'react'
import { act, api, useGet } from '../api.ts'
import { Page, useMe } from '../App.tsx'

interface Candidate { id: number; ward: number; name: string; party: string; symbol: string; about: string }

export function Candidates() {
  const { wards } = useMe()
  const { data, error, reload } = useGet<Candidate[]>('candidates')
  const [edit, setEdit] = useState<Candidate | null>(null)
  const set = (p: Partial<Candidate>) => setEdit(e => e && { ...e, ...p })
  return (
    <Page title="Candidates" about="Har ummeedwar ki ek jaisi, tathya wali jaankari likhein. App sabko naam ke kram me dikhati hai aur kisi ka paksh nahi leti."
      action={<Button leftSection={<IconPlus size={16} />} onClick={() => setEdit({ id: 0, ward: wards[0] ?? 1, name: '', party: '', symbol: '', about: '' })}>Candidate jodein</Button>}>
      {error && <Alert color="red">{error}</Alert>}
      <Table withTableBorder>
        <Table.Thead><Table.Tr><Table.Th>Ward</Table.Th><Table.Th>Naam</Table.Th><Table.Th>Party</Table.Th><Table.Th>Chinh</Table.Th><Table.Th /></Table.Tr></Table.Thead>
        <Table.Tbody>{data?.map(c => (
          <Table.Tr key={c.id}><Table.Td>{c.ward}</Table.Td><Table.Td>{c.name}</Table.Td><Table.Td>{c.party || 'Nirdaliya'}</Table.Td><Table.Td>{c.symbol}</Table.Td>
            <Table.Td><Group gap="xs" justify="flex-end"><Button size="xs" variant="light" onClick={() => setEdit(c)}>Badlein</Button>
              <Button size="xs" variant="subtle" color="red" onClick={() => modals.openConfirmModal({ title: `${c.name} ko hatana hai?`, confirmProps: { color: 'red' }, onConfirm: () => act(() => api('DELETE', `candidates/${c.id}`), 'Hata diya').then(reload) })}>Hatayein</Button></Group></Table.Td></Table.Tr>
        ))}</Table.Tbody>
      </Table>
      {data?.length === 0 && <Text c="dimmed">Abhi koi candidate nahi. Tab tak app kahegi ki jaankari jodi nahi gayi hai.</Text>}
      <Modal opened={!!edit} onClose={() => setEdit(null)} title={edit?.id ? 'Candidate badlein' : 'Naya candidate'}>
        {edit && <Stack>
          <NumberInput label="Ward" min={1} value={edit.ward} onChange={v => set({ ward: Number(v) })} />
          <TextInput label="Naam" required value={edit.name} onChange={e => set({ name: e.currentTarget.value })} />
          <TextInput label="Party" description="Nirdaliya ho to khaali chhodein" value={edit.party} onChange={e => set({ party: e.currentTarget.value })} />
          <TextInput label="Chunav chinh" value={edit.symbol} onChange={e => set({ symbol: e.currentTarget.value })} />
          <Textarea label="Jaankari" description="Shiksha, pesha jaise tathya" autosize minRows={2} value={edit.about} onChange={e => set({ about: e.currentTarget.value })} />
          <Button onClick={async () => {
            const { id, ...body } = edit
            if (await act(() => api(id ? 'PUT' : 'POST', id ? `candidates/${id}` : 'candidates', body), 'Save hua')) { setEdit(null); reload() }
          }}>Save</Button>
        </Stack>}
      </Modal>
    </Page>
  )
}
