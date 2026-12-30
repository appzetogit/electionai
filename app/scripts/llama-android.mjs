// llama.rn ki sirf Android native library utaaro. Beech me toote to dobara chalane par wahin se shuru hota hai.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createReadStream, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

const app = resolve(import.meta.dirname, '..')
const root = join(app, 'node_modules/llama.rn')
const { version } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
const list = JSON.parse(readFileSync(join(root, 'install/native-artifacts.json'), 'utf8')).artifacts
const a = list.find(x => x.assetName.includes('android'))
const marker = join(root, a.markerPath)
if (existsSync(marker) && readFileSync(marker, 'utf8').trim() === a.sha256) {
  console.log('llama.rn Android library pehle se hai.')
  process.exit(0)
}
const cache = join(app, 'node_modules/.cache')
mkdirSync(cache, { recursive: true })
const file = join(cache, `${version}-${a.assetName}`)
const sha = async () => {
  const h = createHash('sha256')
  for await (const c of createReadStream(file)) h.update(c)
  return h.digest('hex')
}
if (!existsSync(file) || (await sha()) !== a.sha256) {
  execFileSync('curl', ['-fL', '--retry', '10', '--retry-all-errors', '--retry-delay', '2', '-C', '-', '-sS', '-o', file, `https://github.com/mybigday/llama.rn/releases/download/v${version}/${a.assetName}`], { stdio: 'inherit' })
  if ((await sha()) !== a.sha256) {
    rmSync(file)
    throw new Error('Checksum galat hai, file hata di. Dobara chalayein.')
  }
}
// Windows me "D:..." ko tar remote host samajhta hai, isliye relative path
execFileSync('tar', ['-xzf', `../.cache/${version}-${a.assetName}`], { cwd: root, stdio: 'inherit' })
if (!existsSync(join(root, a.relativePath))) throw new Error(`Extract ke baad ${a.relativePath} nahi mila`)
writeFileSync(marker, a.sha256 + '\n')
console.log('llama.rn Android library lag gayi:', a.relativePath)
