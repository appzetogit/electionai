import { execFile } from 'node:child_process'
import { resolve } from 'node:path'
import { bump } from './pack.ts'

export const training = { running: false, pending: null as string | null, error: null as string | null }
let timer: NodeJS.Timeout | null = null

/** Badlav ke 3 second baad training. Is beech aur badlav aayein to ek hi baar chalegi. */
export function scheduleTraining(reason: string, delay = 3000) {
  training.pending = reason
  if (training.running) return
  if (timer) clearTimeout(timer)
  timer = setTimeout(start, delay)
}

function start() {
  const reason = training.pending ?? 'manual'
  training.pending = null
  training.running = true
  execFile(process.execPath, [resolve(import.meta.dirname, 'train.ts'), reason], { env: process.env }, (err, _out, stderr) => {
    training.running = false
    training.error = err ? stderr.slice(-500) || err.message : null
    if (err) console.error('Training fail:', training.error)
    bump()
    if (training.pending) scheduleTraining(training.pending)
  })
}
