import { Button, Paper, PasswordInput, Stack, Text } from '@mantine/core'
import { act, api } from '../api.ts'
import { Page } from '../App.tsx'

export function Settings() {
  return (
    <Page title="Settings">
      <Paper withBorder p="lg" maw={420} component="form" onSubmit={async e => {
        e.preventDefault()
        const form = e.currentTarget as unknown as HTMLFormElement
        const f = new FormData(form)
        if (await act(() => api('POST', 'password', { old: f.get('old'), next: f.get('next') }), 'Password badal gaya. Baaki sab jagah se logout ho gaya.')) form.reset()
      }}>
        <Stack>
          <Text fw={600}>Password badlein</Text>
          <PasswordInput name="old" label="Purana password" required autoComplete="current-password" />
          <PasswordInput name="next" label="Naya password" description="Kam se kam 10 akshar" required minLength={10} autoComplete="new-password" />
          <Button type="submit">Badlein</Button>
        </Stack>
      </Paper>
    </Page>
  )
}
