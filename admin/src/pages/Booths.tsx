import { Alert, Table, Text, TextInput } from '@mantine/core'
import { act, api, nf, useGet } from '../api.ts'
import { Page } from '../App.tsx'

interface Booth { ward: number; no: number; station: string; nameHi: string; nameEn: string | null; total: number; male: number; female: number }

export function Booths() {
  const { data, error, reload } = useGet<Booth[]>('booths')
  return (
    <Page title="Booths" about="Excel me booth ka naam sirf Hindi me hai. English naam yahan likhein; English aur Hinglish me poochne walon ko wahi dikhega. Enter dabate hi ya box se bahar click karte hi save ho jata hai.">
      {error && <Alert color="red">{error}</Alert>}
      <Table.ScrollContainer minWidth={760}>
        <Table withTableBorder verticalSpacing="sm">
          <Table.Thead><Table.Tr><Table.Th>Booth</Table.Th><Table.Th>Kendra no.</Table.Th><Table.Th>Hindi naam</Table.Th><Table.Th w="34%">English naam</Table.Th><Table.Th ta="right">Voters</Table.Th><Table.Th ta="right">Purush</Table.Th><Table.Th ta="right">Mahila</Table.Th></Table.Tr></Table.Thead>
          <Table.Tbody>
            {data?.map(b => (
              <Table.Tr key={`${b.ward}-${b.no}`}>
                <Table.Td>{b.no}<Text size="xs" c="dimmed">Ward {b.ward}</Text></Table.Td><Table.Td>{b.station}</Table.Td><Table.Td>{b.nameHi}</Table.Td>
                <Table.Td><TextInput aria-label={`Booth ${b.no} ka English naam`} placeholder="Abhi khaali" defaultValue={b.nameEn ?? ''} onKeyDown={e => e.key === 'Enter' && e.currentTarget.blur()} onBlur={e => {
                  const nameEn = e.currentTarget.value.trim()
                  if (nameEn !== (b.nameEn ?? '')) void act(() => api('PUT', `booths/${b.ward}/${b.no}`, { nameEn }), `Booth ${b.no} save hua`).then(reload)
                }} /></Table.Td>
                <Table.Td ta="right">{nf(b.total)}</Table.Td><Table.Td ta="right">{nf(b.male)}</Table.Td><Table.Td ta="right">{nf(b.female)}</Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      </Table.ScrollContainer>
      {data?.length === 0 && <Text c="dimmed">Pehle Excel upload karein.</Text>}
    </Page>
  )
}
