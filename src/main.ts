import fastify from 'fastify'
import { buildContainer } from './container.js'
import { imageRoutes } from './http/routes/imageRoutes.js'

const { sql, initiateUpload, completeUpload } = buildContainer()

const app = fastify({ logger: true })

await app.register(imageRoutes, { initiateUpload, completeUpload })

app.addHook('onClose', async () => {
  await sql.end()
})

await app.listen({ port: 3000, host: '0.0.0.0' })
