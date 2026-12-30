import { Alert, Badge, Button, Group, Modal, Paper, Stack, Switch, Text, Textarea } from '@mantine/core'
import { modals } from '@mantine/modals'
import { IconPlus } from '@tabler/icons-react'
import { useState } from 'react'
import { act, api, type Faq, useGet } from '../api.ts'
import { Page } from '../App.tsx'

export const blankFaq = (q = ''): Faq => ({ id: 0, questions: q ? [q] : [], hi: '', hing: '', en: '', published: true })

/** onSaved ko naye/purane FAQ ki id milti hai. */
export function FaqForm({ faq, onSaved }: { faq: Faq; onSaved: (id: number) => void }) {
  const [f, setF] = useState(faq)
  const [qs, setQs] = useState(faq.questions.join('\n'))
  return (
    <Stack>
      <Textarea label="Log yeh sawal kaise poochte hain" description="Har line me ek sawal, kam se kam 3. Hindi, Hinglish aur English teeno me likhein. Jitne zyada tareeke, AI utna achha samjhega." autosize minRows={5} value={qs} onChange={e => setQs(e.currentTarget.value)} />
      <Textarea label="Jawab, Hindi" required autosize minRows={2} value={f.hi} onChange={e => setF({ ...f, hi: e.currentTarget.value })} />
      <Textarea label="Jawab, Hinglish" description="Khaali ho to Hindi wala dikhega" autosize minRows={2} value={f.hing} onChange={e => setF({ ...f, hing: e.currentTarget.value })} />
      <Textarea label="Jawab, English" description="Khaali ho to Hindi wala dikhega" autosize minRows={2} value={f.en} onChange={e => setF({ ...f, en: e.currentTarget.value })} />
      <Switch label="Publish: jawab jaanch liya hai, users ko dikhayein" checked={f.published} onChange={e => setF({ ...f, published: e.currentTarget.checked })} />
      <Button onClick={() => {
        const body = { questions: [...new Set(qs.split('\n').map(q => q.trim()).filter(Boolean))], hi: f.hi, hing: f.hing, en: f.en, published: f.published }
        let id = f.id
        void act(async () => {
          if (id) await api('PUT', `faqs/${id}`, body)
          else id = (await api<{ id: number }>('POST', 'faqs', body)).id
        }, body.published ? 'Save hua. AI ab yeh sawal seekh raha hai.' : 'Draft save hua').then(ok => ok && onSaved(id))
      }}>Save</Button>
    </Stack>
  )
}

export function Faqs() {
  const { data, error, reload } = useGet<Faq[]>('faqs')
  const [edit, setEdit] = useState<Faq | null>(null)
  const drafts = data?.filter(f => !f.published).length ?? 0
  return (
    <Page title="FAQ" about="Yahan jo sawal-jawab publish hota hai, AI use apne aap seekh leta hai." action={<Button leftSection={<IconPlus size={16} />} onClick={() => setEdit(blankFaq())}>Naya FAQ</Button>}>
      {error && <Alert color="red">{error}</Alert>}
      {drafts > 0 && <Alert color="yellow" title={`${drafts} drafts jaanchne baaki hain`}>Yeh AI ke likhe drafts hain. Nagar nigam chunav ke niyam State Election Commission tay karta hai, isliye har jawab wahan se mila kar hi publish karein.</Alert>}
      {data?.map(f => (
        <Paper key={f.id} withBorder p="md">
          <Group justify="space-between" align="flex-start" wrap="nowrap">
            <div>
              <Group gap="xs"><Text fw={600}>{f.questions[0]}</Text>{!f.published && <Badge color="yellow" variant="light">Draft</Badge>}<Text size="xs" c="dimmed">{f.questions.length} tarah ke sawal</Text></Group>
              <Text size="sm" mt={4} style={{ whiteSpace: 'pre-line' }}>{f.hing || f.hi}</Text>
            </div>
            <Group gap="xs" wrap="nowrap">
              <Button size="xs" variant="light" onClick={() => setEdit(f)}>{f.published ? 'Badlein' : 'Jaanchein'}</Button>
              <Button size="xs" variant="subtle" color="red" onClick={() => modals.openConfirmModal({ title: 'FAQ hatana hai?', children: <Text size="sm">{f.questions[0]}</Text>, confirmProps: { color: 'red' }, onConfirm: () => act(() => api('DELETE', `faqs/${f.id}`), 'Hata diya').then(reload) })}>Hatayein</Button>
            </Group>
          </Group>
        </Paper>
      ))}
      <Modal opened={!!edit} onClose={() => setEdit(null)} title={edit?.id ? 'FAQ badlein' : 'Naya FAQ'} size="lg">
        {edit && <FaqForm key={edit.id} faq={edit} onSaved={() => (setEdit(null), reload())} />}
      </Modal>
    </Page>
  )
}
