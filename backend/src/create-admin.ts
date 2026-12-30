import { readFileSync } from 'node:fs'
import { createInterface } from 'node:readline/promises'
import { hashPassword } from './auth.ts'
import { client, col, nextId } from './db.ts'

// npm run admin:create -- <username>     (password poochega; dobara chalane par password badal jata hai)
const username = process.argv[2] ?? 'admin'
let password = process.env.ADMIN_PASSWORD
if (!password) {
  const rl = createInterface({ input: process.stdin, output: process.stdout })
  password = await rl.question(`"${username}" ka naya password (kam se kam 10 akshar): `)
  rl.close()
}
if (password.length < 10) {
  console.error('Password kam se kam 10 akshar ka hona chahiye.')
  process.exit(1)
}
await col('admins').updateOne({ _id: username }, { $set: { password: hashPassword(password) } }, { upsert: true })
await col('sessions').deleteMany({ admin: username })
console.log(`Admin "${username}" taiyaar hai.`)

// Pehli baar FAQ ke drafts. Publish tabhi honge jab admin jaanch kar publish kare.
if (!(await col('faqs').findOne())) {
  const drafts = JSON.parse(readFileSync(new URL('../../training/faqs.json', import.meta.url), 'utf8'))
  for (const f of drafts) await col('faqs').insertOne({ _id: await nextId('faqs'), questions: f.questions, hi: f.hi, hing: f.hing, en: f.en, published: false })
  console.log(`${drafts.length} FAQ drafts jode gaye.`)
}
if (import.meta.main) await client.close()
