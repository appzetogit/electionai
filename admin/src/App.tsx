import { Alert, AppShell, Badge, Burger, Button, Center, Group, Image, Loader, NavLink, Paper, PasswordInput, Stack, Text, TextInput, Title } from '@mantine/core'
import { useDisclosure } from '@mantine/hooks'
import { IconBrain, IconBuildingCommunity, IconFileSpreadsheet, IconHelpCircle, IconHome, IconInbox, IconLogout, IconSettings, IconUserStar, IconUsers, IconUsersGroup } from '@tabler/icons-react'
import { createContext, useContext, useState } from 'react'
import { NavLink as RouterLink, Route, Routes, useLocation } from 'react-router'
import { api, type MeInfo, useGet } from './api.ts'
import { Booths } from './pages/Booths.tsx'
import { Candidates } from './pages/Candidates.tsx'
import { Dashboard, type DashboardData } from './pages/Dashboard.tsx'
import { Faqs } from './pages/Faqs.tsx'
import { Inbox } from './pages/Inbox.tsx'
import { Models } from './pages/Models.tsx'
import { Settings } from './pages/Settings.tsx'
import { Upload } from './pages/Upload.tsx'
import { Users, Voters } from './pages/People.tsx'

const Me = createContext<MeInfo & { reload: () => void }>(null as never)
export const useMe = () => useContext(Me)

const NAV = [
  ['/', 'Dashboard', IconHome],
  ['/users', 'App users', IconUsers],
  ['/voters', 'Voter list', IconUsersGroup],
  ['/booths', 'Booths', IconBuildingCommunity],
  ['/candidates', 'Candidates', IconUserStar],
  ['/faq', 'FAQ', IconHelpCircle],
  ['/upload', 'Excel upload', IconFileSpreadsheet],
  ['/inbox', 'Sawal inbox', IconInbox],
  ['/models', 'AI models', IconBrain],
  ['/settings', 'Settings', IconSettings],
] as const

function Login({ onDone }: { onDone: () => void }) {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  return (
    <Center mih="100vh" p="md">
      <Paper withBorder p="xl" w={380} component="form" onSubmit={async e => {
        e.preventDefault()
        const f = new FormData(e.currentTarget as unknown as HTMLFormElement)
        setBusy(true)
        try {
          await api('POST', 'login', { username: f.get('username'), password: f.get('password') })
          onDone()
        } catch (x) {
          setError((x as Error).message)
        }
        setBusy(false)
      }}>
        <Stack>
          <Group><Image src="/icon.svg" w={40} alt="" /><Title order={3}>Election Sarthi</Title></Group>
          <TextInput name="username" label="Email" required autoFocus autoComplete="username" />
          <PasswordInput name="password" label="Password" required autoComplete="current-password" />
          {error && <Alert color="red">{error}</Alert>}
          <Button type="submit" loading={busy}>Login</Button>
        </Stack>
      </Paper>
    </Center>
  )
}

export function App() {
  const me = useGet<MeInfo>('me')
  const [open, menu] = useDisclosure()
  const { pathname } = useLocation()
  if (!me.data && !me.error) return <Center mih="100vh"><Loader /></Center>
  if (!me.data) return me.error === 'Login karein.' ? <Login onDone={me.reload} /> : <Center mih="100vh"><Alert color="red" title="Panel nahi khula">{me.error}</Alert></Center>
  return (
    <Me.Provider value={{ ...me.data, reload: me.reload }}>
      <AppShell header={{ height: 56 }} navbar={{ width: 230, breakpoint: 'sm', collapsed: { mobile: !open } }} padding="lg">
        <AppShell.Header>
          <Group h="100%" px="md" justify="space-between">
            <Group gap="sm">
              <Burger opened={open} onClick={menu.toggle} hiddenFrom="sm" size="sm" aria-label="Menu" />
              <Image src="/icon.svg" w={28} alt="" />
              <Text fw={650}>Election Sarthi</Text>
            </Group>
            <Button variant="subtle" size="xs" leftSection={<IconLogout size={16} />} onClick={() => api('POST', 'logout').finally(() => location.reload())}>{me.data.username} · Logout</Button>
          </Group>
        </AppShell.Header>
        <AppShell.Navbar p="xs"><Nav onGo={menu.close} /></AppShell.Navbar>
        <AppShell.Main key={pathname}>
          <Routes>
            <Route path="/" element={<Dashboard />} />
            <Route path="/users" element={<Users />} />
            <Route path="/voters" element={<Voters />} />
            <Route path="/booths" element={<Booths />} />
            <Route path="/candidates" element={<Candidates />} />
            <Route path="/faq" element={<Faqs />} />
            <Route path="/upload" element={<Upload />} />
            <Route path="/inbox" element={<Inbox />} />
            <Route path="/models" element={<Models />} />
            <Route path="/settings" element={<Settings />} />
            <Route path="*" element={<Text>Yeh page nahi mila.</Text>} />
          </Routes>
        </AppShell.Main>
      </AppShell>
    </Me.Provider>
  )
}

function Nav({ onGo }: { onGo: () => void }) {
  const { pathname } = useLocation()
  const { data } = useGet<DashboardData>('dashboard', 10_000)
  return NAV.map(([to, label, Icon]) => (
    <NavLink key={to} component={RouterLink} to={to} label={label} active={pathname === to} onClick={onGo} leftSection={<Icon size={18} />} style={{ borderRadius: 8 }}
      rightSection={to === '/inbox' && data?.questions ? <Badge size="sm" circle>{data.questions}</Badge> : to === '/models' && data?.training.running ? <Loader size={14} /> : null} />
  ))
}

export function Page({ title, about, action, children }: { title: string; about?: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <Stack maw={1200}>
      <Group justify="space-between" align="flex-start">
        <div><Title order={2}>{title}</Title>{about && <Text c="dimmed" size="sm" maw={680}>{about}</Text>}</div>
        {action}
      </Group>
      {children}
    </Stack>
  )
}
