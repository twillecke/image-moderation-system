import { sql } from '../infra/db/client.js'
import { ImageRepository } from '../infra/db/imageRepository.js'
import { OutboxRepository } from '../infra/db/outboxRepository.js'
import { startRetryWorker } from './retryWorker.js'

const imageRepo  = new ImageRepository(sql)
const outboxRepo = new OutboxRepository(sql)

const interval = startRetryWorker(sql, imageRepo, outboxRepo)

const shutdown = async () => {
  clearInterval(interval)
  await sql.end()
  process.exit(0)
}

process.on('SIGTERM', shutdown)
process.on('SIGINT', shutdown)
