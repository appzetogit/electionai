import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { client, col } from './db.ts'
import { toMe } from './lookup.ts'
import { wardPack } from './pack.ts'
import { buildVault } from './vault.ts'

// npm run offline:apk     Database sirf padhta hai. Iske baad APK dobara build karein.
const dir = resolve(import.meta.dirname, '../../app/android/app/src/main/assets/offline')
const voters = (await col('voters').find({ epic4: { $ne: null } }).toArray()).map(toMe)
const vault = await buildVault(voters)
rmSync(dir, { recursive: true, force: true })
mkdirSync(dir, { recursive: true })
writeFileSync(resolve(dir, 'voters.bin'), vault)
for (const ward of new Set(voters.map(v => v.ward))) {
  const p = await wardPack(ward)
  if (!p) throw new Error(`Ward ${ward} ka AI model nahi bana. Pehle admin panel me Excel lagayein.`)
  writeFileSync(resolve(dir, `ward-${ward}.json`), JSON.stringify({ ...p, built: Date.now() }))
  console.log(`Ward ${ward} ka package likha.`)
}
console.log(`${voters.length} voters, ${(vault.length / 1e6).toFixed(1)} MB. Ab APK build karein.`)
await client.close()
