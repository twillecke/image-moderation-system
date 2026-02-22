import { sql } from '../infra/db/client.js'
import { ImageRepository } from '../infra/db/imageRepository.js'
import { OutboxRepository } from '../infra/db/outboxRepository.js'
import { GcsStorageAdapter } from '../infra/gcs/gcsStorageAdapter.js'
import { MockModerationAdapter } from '../infra/moderation/mockModerationAdapter.js'
import { startModerationWorker } from './moderationWorker.js'

const imageRepo  = new ImageRepository(sql)
const outboxRepo = new OutboxRepository(sql)
const storage    = new GcsStorageAdapter()
const moderation = new MockModerationAdapter()

const interval = startModerationWorker({ outboxRepo, imageRepo, storage, moderation })

const shutdown = async () => {
  clearInterval(interval)
  await sql.end()
  process.exit(0)
}

process.on('SIGTERM', shutdown)
process.on('SIGINT', shutdown)
