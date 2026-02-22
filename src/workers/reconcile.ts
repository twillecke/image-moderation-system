import { buildContainer } from '../container.js'
import { startReconcileWorker } from './reconcileWorker.js'

const { sql, imageRepo, outboxRepo, storage } = buildContainer()

const interval = startReconcileWorker(sql, imageRepo, storage, outboxRepo)

const shutdown = async () => {
  clearInterval(interval)
  await sql.end()
  process.exit(0)
}

process.on('SIGTERM', shutdown)
process.on('SIGINT', shutdown)
