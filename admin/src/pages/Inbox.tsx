import { Alert, Badge, Button, Group, Modal, Paper, SegmentedControl, Select, Text } from '@mantine/core'
import { useState } from 'react'
import { act, api, type Faq, useGet } from '../api.ts'
import { Page, useMe } from '../App.tsx'
import { blankFaq, FaqForm } from './Faqs.tsx'

interface Question { id: string; text: string; lang: string; guess: string; confidence: number; disliked: number; times: number }

export function Inbox() {
  const { intents } = useMe()
  const [status, setStatus] = useState('new')
  const { data, error, reload } = useGet<Question[]>(`questions?status=${status}`)
  const faqs = useGet<Faq[]>('faqs')
  const [making, setMaking] = useState<Question | null>(null)
  const options = [
    { group: 'FAQ', items: (faqs.data ?? []).filter(f => f.published).map(f => ({ value: `faq:${f.id}`, label: f.questions[0]! })) },
    { group: 'App ke jawab', items: Object.entries(intents).map(([value, label]) => ({ value, label })) },
  ]
  const teach = (q: Question, label: string | null) => act(() => api('POST', `questions/${q.id}`, { label }), label ? 'AI yeh sawal seekh raha hai' : 'Chhod diya').then(reload)
  return (
    <Page title="Sawal inbox" about="Yeh sawal AI ko samajh nahi aaye, ya user ne 👎 diya. Sahi jawab chunein, AI usse seekh kar naya version bana lega. Kisne poocha, yeh save nahi hota."
      action={<SegmentedControl value={status} onChange={setStatus} data={[{ value: 'new', label: 'Naye' }, { value: 'done', label: 'Sikhaye' }, { value: 'ignored', label: 'Chhode' }]} />}>
      {error && <Alert color="red">{error}</Alert>}
      {data?.length === 0 && <Text c="dimmed">Yahan abhi koi sawal nahi hai.</Text>}
      {data?.map(q => (
        <Paper key={q.id} withBorder p="md">
          <Group justify="space-between">
            <div>
              <Text fw={600}>{q.text}</Text>
              <Group gap="xs" mt={4}>
                {q.disliked > 0 && <Badge color="red" variant="light">👎 galat jawab</Badge>}
                {q.times > 1 && <Badge variant="light">{q.times} baar poocha</Badge>}
                <Text size="xs" c="dimmed">AI ka andaza: {intents[q.guess] ?? faqs.data?.find(f => `faq:${f.id}` === q.guess)?.questions[0] ?? 'pata nahi'}</Text>
              </Group>
            </div>
            <Group gap="xs">
              <Select w={280} searchable placeholder="Sahi jawab chunein" aria-label="Sahi jawab" data={options} value={null} onChange={v => v && teach(q, v)} />
              <Button variant="light" onClick={() => setMaking(q)}>Naya FAQ</Button>
              {status === 'new' && <Button variant="subtle" color="gray" onClick={() => teach(q, null)}>Chhodein</Button>}
            </Group>
          </Group>
        </Paper>
      ))}
      <Modal opened={!!making} onClose={() => setMaking(null)} title="Is sawal ka naya FAQ" size="lg">
        {making && <FaqForm faq={blankFaq(making.text)} onSaved={id => {
          // FAQ draft ho to yeh sawal publish hone par sikhaya jayega
          void api('POST', `questions/${making.id}`, { label: `faq:${id}` }).then(() => (setMaking(null), reload(), faqs.reload()))
        }} />}
      </Modal>
    </Page>
  )
}
