import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { MongoClient, type ClientSession, type ObjectId } from 'mongodb'

/** Upload ki hui Excel files isi PC par rehti hain. Baaki sab MongoDB me. */
export const DATA = resolve(process.env.DATA_DIR ?? resolve(import.meta.dirname, '../data'))
mkdirSync(resolve(DATA, 'uploads'), { recursive: true })

if (!process.env.MONGODB_URI) throw new Error('backend/.env me MONGODB_URI bharein. Namoona .env.example me hai.')
export const client = new MongoClient(process.env.MONGODB_URI, { compressors: ['zlib'], serverSelectionTimeoutMS: 10_000 })

type Name = 'admins' | 'sessions' | 'voters' | 'booths' | 'uploads' | 'app_users' | 'candidates' | 'faqs' | 'questions' | 'examples' | 'models' | 'settings' | 'counters'
export type Doc = { _id: any; [field: string]: any }
export const col = (name: Name) => client.db().collection<{ _id: string | number | ObjectId; [field: string]: any }>(name)

try {
  await Promise.all([
    col('voters').createIndex({ epic4: 1 }),
    col('voters').createIndex({ ward: 1, part: 1, serial: 1 }),
    col('app_users').createIndex({ token: 1 }, { unique: true }),
    col('app_users').createIndex({ device: 1, voter_key: 1 }, { unique: true }),
    col('questions').createIndex({ key: 1 }, { unique: true }),
    col('sessions').createIndex({ expires: 1 }, { expireAfterSeconds: 0 }),
  ])
} catch (e) {
  await client.close()
  throw new Error(`MongoDB se connection nahi hua (${(e as Error).message}). Internet, .env ka password, aur Atlas > Network Access me is PC ka IP dekhein.`)
}

/** FAQ, model waghairah ke chhote number: 1, 2, 3... Hataya hua number dobara kabhi nahi milta. */
export const nextId = async (name: Name): Promise<number> =>
  (await col('counters').findOneAndUpdate({ _id: name }, { $inc: { n: 1 } }, { upsert: true, returnDocument: 'after' }))!.n

/** Ya to sab likha jayega ya kuch nahi. fn dobara bhi chal sakta hai, isliye usme sirf database ka kaam ho. */
export const tx = (fn: (session: ClientSession) => Promise<void>) => client.withSession(s => s.withTransaction(fn))

/** API me `_id` ki jagah `id` jata hai. */
export const out = ({ _id, ...d }: Doc): Record<string, any> => ({ id: _id, ...d })
