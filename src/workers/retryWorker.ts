import type { Sql } from '../infra/db/client.js'
import type { IImageRepository } from '../ports/IImageRepository.js'
import type { IOutboxRepository } from '../ports/IOutboxRepository.js'
import { IMAGE_READY_FOR_MODERATION } from '../domain/events/imageEvents.js'
import type { TransactionSql } from 'postgres'

const POLL_INTERVAL_MS = 10 * 60 * 1000

export async function runRetryTick(
  sql: Sql,
  imageRepo: IImageRepository,
  outboxRepo: IOutboxRepository,
): Promise<void> {
  const failedImages = await imageRepo.findFailed()

  if (failedImages.length === 0) return

  console.log(`[RetryWorker] Found ${failedImages.length} FAILED image(s) to re-queue`)

  for (const img of failedImages) {
    try {
      await sql.begin(async (tx: TransactionSql) => {
        await imageRepo.updateStatusTx(tx, img.id, 'PENDING')
        await outboxRepo.insertTx(tx, {
          image_id: img.id,
          event_type: IMAGE_READY_FOR_MODERATION,
          payload: { imageId: img.id, objectKey: img.object_key },
        })
      })
      console.log(`[RetryWorker] Image ${img.id} re-queued → PENDING`)
    } catch (err) {
      console.error(`[RetryWorker] Failed to re-queue image ${img.id}:`, err)
    }
  }
}

export function startRetryWorker(
  sql: Sql,
  imageRepo: IImageRepository,
  outboxRepo: IOutboxRepository,
): NodeJS.Timeout {
  console.log(`[RetryWorker] Starting, poll interval ${POLL_INTERVAL_MS}ms`)
  const tick = () => runRetryTick(sql, imageRepo, outboxRepo).catch(console.error)
  void tick()
  return setInterval(tick, POLL_INTERVAL_MS)
}
