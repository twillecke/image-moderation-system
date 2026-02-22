import type { Sql } from '../infra/db/client.js'
import type { IImageRepository } from '../ports/IImageRepository.js'
import type { IStoragePort } from '../ports/IStoragePort.js'
import type { IOutboxRepository } from '../ports/IOutboxRepository.js'
import { IMAGE_READY_FOR_MODERATION } from '../domain/events/imageEvents.js'
import type { TransactionSql } from 'postgres'

const DEFAULT_STALE_MINUTES = 15
const POLL_INTERVAL_MS = 30 * 60 * 1000

export async function runReconcileTick(
  sql: Sql,
  imageRepo: IImageRepository,
  storage: IStoragePort,
  outboxRepo: IOutboxRepository,
  staleMinutes = DEFAULT_STALE_MINUTES,
): Promise<void> {
  const stuckRows = await imageRepo.findStaleProcessing(staleMinutes)

  if (stuckRows.length === 0) return

  console.log(`[ReconcileWorker] Found ${stuckRows.length} stuck PROCESSING image(s) older than ${staleMinutes}min`)

  for (const row of stuckRows) {
    try {
      const meta = await storage.headObject(row.object_key)

      if (meta.exists) {
        // Object is still in quarantine — worker crashed before moving it
        // Reset to PENDING so moderation worker picks it up again
        await sql.begin(async (tx: TransactionSql) => {
          await imageRepo.updateStatusTx(tx, row.id, 'PENDING')
          await outboxRepo.insertTx(tx, {
            image_id: row.id,
            event_type: IMAGE_READY_FOR_MODERATION,
            payload: { imageId: row.id, objectKey: row.object_key },
          })
        })
        console.log(`[ReconcileWorker] Image ${row.id} reset → PENDING (object still in quarantine)`)
      } else {
        // Object is gone — we don't know the outcome; mark as FAILED for manual review
        await imageRepo.updateStatus(row.id, 'FAILED')
        console.log(`[ReconcileWorker] Image ${row.id} → FAILED (object not found in storage)`)
      }
    } catch (err) {
      console.error(`[ReconcileWorker] Failed to reconcile image ${row.id}:`, err)
    }
  }
}

export function startReconcileWorker(
  sql: Sql,
  imageRepo: IImageRepository,
  storage: IStoragePort,
  outboxRepo: IOutboxRepository,
): NodeJS.Timeout {
  console.log(`[ReconcileWorker] Starting, poll interval ${POLL_INTERVAL_MS}ms, stale threshold ${DEFAULT_STALE_MINUTES}min`)
  const tick = () => runReconcileTick(sql, imageRepo, storage, outboxRepo).catch(console.error)
  void tick()
  return setInterval(tick, POLL_INTERVAL_MS)
}
