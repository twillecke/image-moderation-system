import fastify from 'fastify'
import { sql } from './infra/db/client.js'
import { ImageRepository } from './infra/db/imageRepository.js'
import { OutboxRepository } from './infra/db/outboxRepository.js'
import { GcsStorageAdapter } from './infra/gcs/gcsStorageAdapter.js'
import { InitiateUploadUseCase } from './useCases/initiateUpload.js'
import { CompleteUploadUseCase } from './useCases/completeUpload.js'
import { imageRoutes } from './http/routes/imageRoutes.js'

const imageRepo  = new ImageRepository(sql)
const outboxRepo = new OutboxRepository(sql)
const storage    = new GcsStorageAdapter()

const initiateUpload = new InitiateUploadUseCase(imageRepo, storage)
const completeUpload = new CompleteUploadUseCase(sql, imageRepo, outboxRepo, storage)

const app = fastify({ logger: true })

await app.register(imageRoutes, { initiateUpload, completeUpload })

app.addHook('onClose', async () => {
  await sql.end()
})

await app.listen({ port: 3000, host: '0.0.0.0' })
