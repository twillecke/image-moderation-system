import { buildContainer } from '../container.js'
import { startCleanupWorker } from './cleanupWorker.js'

const { sql, imageRepo, storage } = buildContainer()

const interval = startCleanupWorker(imageRepo, storage)

const shutdown = async () => {
  clearInterval(interval)
  await sql.end()
  process.exit(0)
}

process.on('SIGTERM', shutdown)
process.on('SIGINT', shutdown)
