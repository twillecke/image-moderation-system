import { sql } from '../infra/db/client.js'
import { ImageRepository } from '../infra/db/imageRepository.js'
import { OutboxRepository } from '../infra/db/outboxRepository.js'
import { GcsStorageAdapter } from '../infra/gcs/gcsStorageAdapter.js'
import { startReconcileWorker } from './reconcileWorker.js'

const imageRepo  = new ImageRepository(sql)
const outboxRepo = new OutboxRepository(sql)
const storage    = new GcsStorageAdapter()

const interval = startReconcileWorker(sql, imageRepo, storage, outboxRepo)

const shutdown = async () => {
  clearInterval(interval)
  await sql.end()
  process.exit(0)
}

process.on('SIGTERM', shutdown)
process.on('SIGINT', shutdown)
