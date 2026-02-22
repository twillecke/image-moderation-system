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

  try {
    if (event.event_type === IMAGE_READY_FOR_MODERATION) {
      const payload = event.payload as { imageId: string; objectKey: string }

      await imageRepo.updateStatus(payload.imageId, 'PROCESSING')

      const result = await moderation.moderate(payload.objectKey)

      if (result.decision === 'APPROVED') {
        await storage.moveToPublic(payload.objectKey)
        await imageRepo.updateStatus(payload.imageId, 'PROCESSED')
      } else {
        await storage.deleteObjectIfExists(payload.objectKey)
        await imageRepo.updateStatus(payload.imageId, 'DENIED')
      }

      await outboxRepo.markDone(event.id)
    }
  } catch (err) {
    console.error(`[ModerationWorker] Error processing event ${event.id}:`, err)
    const payload = event.payload as { imageId?: string }
    if (payload.imageId) {
      await imageRepo.updateStatus(payload.imageId, 'FAILED').catch(() => {})
    }
    await outboxRepo.markFailed(event.id)
  }
}

export function startModerationWorker(deps: Omit<ModerationTickDeps, 'workerId'>): NodeJS.Timeout {
  const workerId = randomUUID()
  const tick = () => runModerationTick({ ...deps, workerId }).catch(console.error)
  void tick()
  return setInterval(tick, POLL_INTERVAL_MS)
}
