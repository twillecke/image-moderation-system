import { buildContainer } from '../container.js'
import { startModerationWorker } from './moderationWorker.js'

const { sql, imageRepo, outboxRepo, storage, moderation } = buildContainer()

const interval = startModerationWorker({ outboxRepo, imageRepo, storage, moderation })

const shutdown = async () => {
  clearInterval(interval)
  await sql.end()
  process.exit(0)
}

process.on('SIGTERM', shutdown)
process.on('SIGINT', shutdown)
