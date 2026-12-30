import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { MongoMemoryReplSet } from 'mongodb-memory-server-core'

// Tests asli voter list se chalte hain, isliye database isi PC par banta hai aur test ke saath mit jata hai.
// .env wala Atlas yahan kabhi istemal nahi hota.
const mongo = await MongoMemoryReplSet.create({ binary: { version: '8.2.6' }, replSet: { count: 1, storageEngine: 'wiredTiger' } })
process.env.MONGODB_URI = mongo.getUri('sarthi')
process.env.DATA_DIR = mkdtempSync(join(tmpdir(), 'sarthi-'))
process.env.NODE_ENV = 'test'

export async function stop() {
  await (await import('./db.ts')).client.close()
  await mongo.stop()
}
