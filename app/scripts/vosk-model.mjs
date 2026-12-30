// Bina internet Hindi sunne wala model (Vosk, Apache 2.0, 44MB) APK ke assets me rakho. Git me nahi jata.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

const NAME = 'vosk-model-small-hi-0.22'
const SHA = '7c50a10866889f0ac21d912c20537a055a597ed09fc1d3e5bcd798f9f0017e48'
const app = resolve(import.meta.dirname, '..')
const assets = join(app, 'android/app/src/main/assets')
const out = join(assets, 'model-hi')
if (existsSync(join(out, 'uuid')) && readFileSync(join(out, 'uuid'), 'utf8') === SHA) {
  console.log('Hindi awaaz ka model pehle se hai.')
  process.exit(0)
}
const cache = join(app, 'node_modules/.cache')
mkdirSync(cache, { recursive: true })
const zip = join(cache, `${NAME}.zip`)
const good = () => existsSync(zip) && createHash('sha256').update(readFileSync(zip)).digest('hex') === SHA
if (!good()) {
  execFileSync('curl', ['-fL', '--retry', '10', '--retry-all-errors', '--retry-delay', '2', '-C', '-', '-sS', '-o', zip, `https://alphacephei.com/vosk/models/${NAME}.zip`], { stdio: 'inherit' })
  if (!good()) {
    rmSync(zip)
    throw new Error('Checksum galat hai, file hata di. Dobara chalayein.')
  }
}
rmSync(join(cache, NAME), { recursive: true, force: true })
// Windows ka apna tar zip khol leta hai, Git Bash ka nahi. Linux/Mac par unzip.
if (process.platform === 'win32') execFileSync(join(process.env.SystemRoot, 'System32/tar.exe'), ['-xf', `${NAME}.zip`], { cwd: cache, stdio: 'inherit' })
else execFileSync('unzip', ['-q', '-o', `${NAME}.zip`], { cwd: cache, stdio: 'inherit' })
rmSync(out, { recursive: true, force: true })
mkdirSync(assets, { recursive: true })
renameSync(join(cache, NAME), out)
// App isi se jaanti hai ki phone me nikla hua model yahi hai ya purana
writeFileSync(join(out, 'uuid'), SHA)
console.log('Hindi awaaz ka model lag gaya:', readdirSync(out).join(', '))
