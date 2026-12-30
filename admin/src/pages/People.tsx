import { ActionIcon, Alert, Group, NumberInput, Text, TextInput, Tooltip } from '@mantine/core'
import { useDebouncedValue } from '@mantine/hooks'
import { modals } from '@mantine/modals'
import { IconSearch, IconTrash } from '@tabler/icons-react'
import { DataTable, type DataTableColumn } from 'mantine-datatable'
import { useState } from 'react'
import { act, api, dt, nf, useGet } from '../api.ts'
import { Page } from '../App.tsx'

interface Person { id: string; ward: number; part: number; booth: number; serial: number | null; name_en: string | null; name_hi: string | null; age: number | null; sex: string | null }
interface User extends Person { created: number; last_seen: number }
interface Voter extends Person { epic: string | null; rel_en: string; relation: string; house: string | null; area: string | null }

function Search<T extends { id: string }>({ path, columns, empty, reloadRef }: { path: string; columns: DataTableColumn<T>[]; empty: string; reloadRef?: { current: () => void } }) {
  const [q, setQ] = useState('')
  const [booth, setBooth] = useState<number | string>('')
  const [page, setPage] = useState(1)
  const [text] = useDebouncedValue(q, 300)
  const { data, error, reload } = useGet<{ total: number; rows: T[] }>(`${path}?${new URLSearchParams({ q: text, page: String(page), ...(booth ? { booth: String(booth) } : {}) })}`)
  if (reloadRef) reloadRef.current = reload
  return (
    <>
      <Group>
        <TextInput flex={1} maw={420} placeholder="Naam (Hindi/English) ya EPIC number" aria-label="Khojein" leftSection={<IconSearch size={16} />} value={q} onChange={e => (setQ(e.currentTarget.value), setPage(1))} />
        {path === 'voters' && <NumberInput w={120} placeholder="Booth" aria-label="Booth number" min={1} value={booth} onChange={v => (setBooth(v), setPage(1))} />}
        {data && <Text size="sm" c="dimmed">{nf(data.total)} mile</Text>}
      </Group>
      {error && <Alert color="red">{error}</Alert>}
      <DataTable withTableBorder highlightOnHover minHeight={180} columns={columns} records={data?.rows ?? []} fetching={!data && !error} noRecordsText={empty} totalRecords={data?.total ?? 0} recordsPerPage={25} page={page} onPageChange={setPage} />
    </>
  )
}

const name = (p: Person) => p.name_en ? <><Text size="sm" fw={500}>{p.name_en}</Text><Text size="xs" c="dimmed">{p.name_hi}</Text></> : <Text size="sm" c="orange">Nayi list me nahi mila</Text>

export function Users() {
  const ref = { current: () => {} }
  return (
    <Page title="App users" about="Jin logon ne app me apna naam aur voter ID verify karke login kiya hai.">
      <Search<User> path="users" empty="Abhi koi user nahi" reloadRef={ref} columns={[
        { accessor: 'name_en', title: 'Naam', render: name },
        { accessor: 'ward', title: 'Ward' }, { accessor: 'booth', title: 'Booth' }, { accessor: 'serial', title: 'Serial' }, { accessor: 'age', title: 'Umar' }, { accessor: 'sex', title: 'Ling' },
        { accessor: 'created', title: 'Juda', render: u => dt(u.created) }, { accessor: 'last_seen', title: 'Aakhri baar online', render: u => dt(u.last_seen) },
        { accessor: 'x', title: '', render: u => (
          <Tooltip label="User hatao"><ActionIcon variant="subtle" color="red" aria-label="User hatao" onClick={() => modals.openConfirmModal({
            title: 'User hatana hai?', children: <Text size="sm">Is phone ko dobara login karna padega. Voter list par koi asar nahi hoga.</Text>, confirmProps: { color: 'red' },
            onConfirm: () => act(() => api('DELETE', `users/${u.id}`), 'User hata diya').then(() => ref.current()),
          })}><IconTrash size={16} /></ActionIcon></Tooltip>) },
      ]} />
    </Page>
  )
}

export function Voters() {
  return (
    <Page title="Voter list" about="Excel se aaya data. Badlav ke liye nayi Excel upload karein.">
      <Search<Voter> path="voters" empty="Koi voter nahi mila" columns={[
        { accessor: 'name_en', title: 'Naam', render: name }, { accessor: 'rel_en', title: 'Pita / pati' }, { accessor: 'epic', title: 'EPIC', render: v => v.epic ?? <Text size="sm" c="dimmed">khaali</Text> },
        { accessor: 'booth', title: 'Booth' }, { accessor: 'serial', title: 'Serial' }, { accessor: 'age', title: 'Umar' }, { accessor: 'sex', title: 'Ling' }, { accessor: 'house', title: 'Ghar' }, { accessor: 'area', title: 'Area' },
      ]} />
    </Page>
  )
}
