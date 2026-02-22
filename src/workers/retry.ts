import { buildContainer } from '../container.js'
import { startRetryWorker } from './retryWorker.js'

const { sql, imageRepo, outboxRepo } = buildContainer()

const interval = startRetryWorker(sql, imageRepo, outboxRepo)

const shutdown = async () => {
  clearInterval(interval)
  await sql.end()
  process.exit(0)
}

process.on('SIGTERM', shutdown)
process.on('SIGINT', shutdown)
