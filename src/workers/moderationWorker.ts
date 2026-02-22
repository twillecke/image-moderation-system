import { randomUUID } from 'node:crypto'
import type { IOutboxRepository } from '../ports/IOutboxRepository.js'
import type { IImageRepository } from '../ports/IImageRepository.js'
import type { IStoragePort } from '../ports/IStoragePort.js'
import type { IModerationPort } from '../ports/IModerationPort.js'
import { IMAGE_READY_FOR_MODERATION } from '../domain/events/imageEvents.js'

const POLL_INTERVAL_MS = 2000

interface ModerationTickDeps {
  outboxRepo: IOutboxRepository
  imageRepo: IImageRepository
  storage: IStoragePort
  moderation: IModerationPort
  workerId: string
}

export async function runModerationTick(deps: ModerationTickDeps): Promise<void> {
  const { outboxRepo, imageRepo, storage, moderation, workerId } = deps

  const event = await outboxRepo.claimNext(workerId)
  if (!event) return

  console.log(`[ModerationWorker:${workerId}] Claimed event ${event.id} (type=${event.event_type}, attempt=${event.attempt_count})`)

  try {
    if (event.event_type === IMAGE_READY_FOR_MODERATION) {
      const payload = event.payload as { imageId: string; objectKey: string }

      await imageRepo.updateStatus(payload.imageId, 'PROCESSING')
      console.log(`[ModerationWorker:${workerId}] Image ${payload.imageId} → PROCESSING`)

      const result = await moderation.moderate(payload.objectKey)
      console.log(`[ModerationWorker:${workerId}] Moderation decision for ${payload.objectKey}: ${result.decision}`)

      if (result.decision === 'APPROVED') {
        await storage.moveToPublic(payload.objectKey)
        await imageRepo.updateStatus(payload.imageId, 'PROCESSED')
        console.log(`[ModerationWorker:${workerId}] Image ${payload.imageId} → PROCESSED (moved to public)`)
      } else {
        await storage.deleteObjectIfExists(payload.objectKey)
        await imageRepo.updateStatus(payload.imageId, 'DENIED')
        console.log(`[ModerationWorker:${workerId}] Image ${payload.imageId} → DENIED (object deleted)`)
      }

      await outboxRepo.markDone(event.id)
      console.log(`[ModerationWorker:${workerId}] Event ${event.id} marked DONE`)
    } else {
      console.warn(`[ModerationWorker:${workerId}] Unknown event type "${event.event_type}" for event ${event.id}, skipping`)
    }
  } catch (err) {
    console.error(`[ModerationWorker:${workerId}] Error processing event ${event.id}:`, err)
    const payload = event.payload as { imageId?: string }
    if (payload.imageId) {
      await imageRepo.updateStatus(payload.imageId, 'FAILED').catch(() => {})
      console.log(`[ModerationWorker:${workerId}] Image ${payload.imageId} → FAILED`)
    }
    await outboxRepo.markFailed(event.id)
  }
}

export function startModerationWorker(deps: Omit<ModerationTickDeps, 'workerId'>): NodeJS.Timeout {
  const workerId = randomUUID()
  console.log(`[ModerationWorker:${workerId}] Starting, poll interval ${POLL_INTERVAL_MS}ms`)
  const tick = () => runModerationTick({ ...deps, workerId }).catch(console.error)
  void tick()
  return setInterval(tick, POLL_INTERVAL_MS)
}
