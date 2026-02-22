import { sql } from '../infra/db/client.js'
import { ImageRepository } from '../infra/db/imageRepository.js'
import { GcsStorageAdapter } from '../infra/gcs/gcsStorageAdapter.js'
import { startCleanupWorker } from './cleanupWorker.js'

const imageRepo = new ImageRepository(sql)
const storage   = new GcsStorageAdapter()

const interval = startCleanupWorker(imageRepo, storage)

const shutdown = async () => {
  clearInterval(interval)
  await sql.end()
  process.exit(0)
}

process.on('SIGTERM', shutdown)
process.on('SIGINT', shutdown)
