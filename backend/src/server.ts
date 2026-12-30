import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import cookie from '@fastify/cookie'
import helmet from '@fastify/helmet'
import multipart from '@fastify/multipart'
import fastifyStatic from '@fastify/static'
import Fastify from 'fastify'
import { ZodError } from 'zod'
import { adminRoutes } from './admin.ts'
import { col } from './db.ts'
import { AppError } from './errors.ts'
import { publicRoutes } from './public.ts'

export async function buildApp() {
  const app = Fastify({ bodyLimit: 200_000, trustProxy: process.env.TRUST_PROXY === '1', logger: process.env.NODE_ENV === 'test' ? false : { level: 'warn' } })
  // HTTPS na ho to browser ko https par bhejne wala rule band rakhna padta hai, warna local panel khulega hi nahi
  const https = process.env.HTTPS === '1'
  await app.register(helmet, { hsts: https, contentSecurityPolicy: { directives: { upgradeInsecureRequests: https ? [] : null } } })
  await app.register(cookie)
  await app.register(multipart, { limits: { fileSize: 30 * 1024 * 1024, files: 1 } })

  app.setErrorHandler((e: Error & { statusCode?: number }, req, reply) => {
    if (e instanceof AppError) return reply.code(e.status).send({ code: e.code, message: e.message })
    if (e instanceof ZodError) return reply.code(400).send({ code: 'invalid', message: e.issues.map(i => i.message).join('. ') })
    if (e.statusCode === 413) return reply.code(413).send({ code: 'too_big', message: 'File 30MB se badi hai.' })
    if (e.statusCode && e.statusCode < 500) return reply.code(e.statusCode).send({ code: 'bad_request', message: e.message })
    req.log.error(e)
    return reply.code(500).send({ code: 'server', message: 'Server me gadbad hui. Dobara try karein.' })
  })

  await app.register(publicRoutes, { prefix: '/api' })
  await app.register(adminRoutes, { prefix: '/api/admin' })
  const dist = resolve(import.meta.dirname, '../../admin/dist')
  if (existsSync(dist)) {
    await app.register(fastifyStatic, { root: dist })
    app.setNotFoundHandler((req, reply) => (req.method === 'GET' && !req.url.startsWith('/api') ? reply.sendFile('index.html') : reply.code(404).send({ code: 'not_found', message: 'Nahi mila.' })))
  }
  return app
}

if (import.meta.main) {
  const app = await buildApp()
  // Default: sirf isi PC se khulega. WiFi par kholna ho to HOST=0.0.0.0
  const url = await app.listen({ host: process.env.HOST ?? '127.0.0.1', port: Number(process.env.PORT ?? 4000) })
  console.log(`Election Sarthi server: ${url}`)
  if (!(await col('admins').findOne())) console.log('Pehle admin banayein:  npm run admin:create -- admin')
}
