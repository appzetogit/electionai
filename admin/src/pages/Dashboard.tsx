import { Alert, Anchor, Loader, Paper, SimpleGrid, Table, Text } from '@mantine/core'
import { Link } from 'react-router'
import { nf, pct, type Training, useGet } from '../api.ts'
import { Page } from '../App.tsx'

export interface DashboardData {
  voters: number; booths: number; users: number; active: number; questions: number; faqs: number; drafts: number
  model: { id: number; accuracy: number; created: number } | null; training: Training; byBooth: { ward: number; booth: number; n: number }[]
}

export function Dashboard() {
  const { data: d, error } = useGet<DashboardData>('dashboard', 10_000)
  if (error) return <Alert color="red">{error}</Alert>
  if (!d) return <Loader />
  const tiles: [string, string, string, string][] = [
    ['App users', nf(d.users), `${nf(d.active)} pichle 7 din me active`, '/users'],
    ['Voters', nf(d.voters), `${d.booths} booths`, '/voters'],
    ['Naye sawal', nf(d.questions), 'jo AI ko samajh nahi aaye', '/inbox'],
    ['AI accuracy', d.model ? pct(d.model.accuracy) : 'Model nahi', d.training.running ? 'Abhi training chal rahi hai' : d.model ? `Version ${d.model.id}` : 'Excel upload karein', '/models'],
  ]
  return (
    <Page title="Dashboard">
      {!d.voters && <Alert title="Shuru karein">Abhi koi voter data nahi hai. <Anchor inherit component={Link} to="/upload">Excel upload karein</Anchor>, AI model apne aap ban jayega.</Alert>}
      {d.voters > 0 && d.drafts > 0 && <Alert color="yellow" title={`${d.drafts} FAQ draft me hain`}>Users ko yeh jawab nahi dikhte. <Anchor inherit component={Link} to="/faq">Jaanch kar publish karein</Anchor>.</Alert>}
      <SimpleGrid cols={{ base: 1, xs: 2, lg: 4 }}>
        {tiles.map(([label, value, note, to]) => (
          <Paper key={label} withBorder p="md" component={Link} to={to} style={{ color: 'inherit', textDecoration: 'none' }}>
            <Text size="sm" c="dimmed">{label}</Text>
            <Text fz={28} fw={650}>{value}</Text>
            <Text size="sm" c="dimmed">{note}</Text>
          </Paper>
        ))}
      </SimpleGrid>
      <Paper withBorder p="md">
        <Text fw={600} mb="xs">Booth ke hisaab se app users</Text>
        {d.byBooth.length ? (
          <Table><Table.Thead><Table.Tr><Table.Th>Ward</Table.Th><Table.Th>Booth</Table.Th><Table.Th ta="right">Users</Table.Th></Table.Tr></Table.Thead>
            <Table.Tbody>{d.byBooth.map(b => <Table.Tr key={`${b.ward}-${b.booth}`}><Table.Td>{b.ward}</Table.Td><Table.Td>{b.booth}</Table.Td><Table.Td ta="right">{nf(b.n)}</Table.Td></Table.Tr>)}</Table.Tbody></Table>
        ) : <Text c="dimmed" size="sm">Abhi kisi ne app me login nahi kiya.</Text>}
      </Paper>
    </Page>
  )
}
