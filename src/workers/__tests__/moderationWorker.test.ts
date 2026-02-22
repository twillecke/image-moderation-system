import { describe, it, expect, vi, beforeEach } from 'vitest'
import { runModerationTick } from '../moderationWorker.js'
import type { IOutboxRepository } from '../../ports/IOutboxRepository.js'
import type { IImageRepository } from '../../ports/IImageRepository.js'
import type { IStoragePort } from '../../ports/IStoragePort.js'
import type { IModerationPort } from '../../ports/IModerationPort.js'
import type { OutboxEventRow } from '../../domain/events/imageEvents.js'
import { IMAGE_READY_FOR_MODERATION } from '../../domain/events/imageEvents.js'

function makeOutboxEvent(overrides: Partial<OutboxEventRow> = {}): OutboxEventRow {
  return {
    id: 'event-uuid',
    image_id: 'img-uuid',
    event_type: IMAGE_READY_FOR_MODERATION,
    status: 'PROCESSING',
    payload: { imageId: 'img-uuid', objectKey: 'quarantine/img-uuid' },
    attempt_count: 1,
    created_at: new Date(),
    locked_at: new Date(),
    locked_by: 'worker-1',
    ...overrides,
  }
}

function makeOutboxRepo(event: OutboxEventRow | null = makeOutboxEvent()): IOutboxRepository {
  return {
    claimNext: vi.fn().mockResolvedValue(event),
    markDone: vi.fn().mockResolvedValue(undefined),
    markFailed: vi.fn().mockResolvedValue(undefined),
    insertTx: vi.fn(),
  }
}

function makeImageRepo(): IImageRepository {
  return {
    updateStatus: vi.fn().mockResolvedValue({}),
    create: vi.fn(),
    findById: vi.fn(),
    updateStatusTx: vi.fn(),
    findStaleUploading: vi.fn(),
    findFailed: vi.fn(),
    findStaleProcessing: vi.fn(),
  }
}

function makeStoragePort(): IStoragePort {
  return {
    moveToPublic: vi.fn().mockResolvedValue('public/img-uuid'),
    deleteObjectIfExists: vi.fn().mockResolvedValue(undefined),
    generatePresignedUploadUrl: vi.fn(),
    headObject: vi.fn(),
    deleteObject: vi.fn(),
  }
}

function makeModerationPort(decision: 'APPROVED' | 'DENIED' = 'APPROVED'): IModerationPort {
  return {
    moderate: vi.fn().mockResolvedValue({ decision }),
  }
}

describe('runModerationTick', () => {
  let imageRepo: IImageRepository
  let storage: IStoragePort

  beforeEach(() => {
    imageRepo = makeImageRepo()
    storage = makeStoragePort()
  })

  it('does nothing when there is no pending event', async () => {
    const outboxRepo = makeOutboxRepo(null)

    await runModerationTick({
      outboxRepo,
      imageRepo,
      storage,
      moderation: makeModerationPort(),
      workerId: 'w1',
    })

    expect(imageRepo.updateStatus).not.toHaveBeenCalled()
  })

  it('sets status to PROCESSING before calling moderation API', async () => {
    const moderation = makeModerationPort('APPROVED')
    const outboxRepo = makeOutboxRepo()

    await runModerationTick({ outboxRepo, imageRepo, storage, moderation, workerId: 'w1' })

    const processingCall = vi.mocked(imageRepo.updateStatus).mock.calls.find(
      ([, status]) => status === 'PROCESSING'
    )
    const moderationCall = vi.mocked(moderation.moderate).mock.invocationCallOrder[0]!
    const processingCallOrder = vi.mocked(imageRepo.updateStatus).mock.invocationCallOrder[
      vi.mocked(imageRepo.updateStatus).mock.calls.indexOf(processingCall!)
    ]!

    expect(processingCallOrder).toBeLessThan(moderationCall)
  })

  describe('APPROVED decision', () => {
    it('moves the object to public bucket', async () => {
      await runModerationTick({
        outboxRepo: makeOutboxRepo(),
        imageRepo,
        storage,
        moderation: makeModerationPort('APPROVED'),
        workerId: 'w1',
      })

      expect(storage.moveToPublic).toHaveBeenCalledWith('quarantine/img-uuid')
    })

    it('sets image status to PROCESSED', async () => {
      await runModerationTick({
        outboxRepo: makeOutboxRepo(),
        imageRepo,
        storage,
        moderation: makeModerationPort('APPROVED'),
        workerId: 'w1',
      })

      expect(imageRepo.updateStatus).toHaveBeenCalledWith('img-uuid', 'PROCESSED')
    })

    it('marks the outbox event as DONE', async () => {
      const outboxRepo = makeOutboxRepo()
      await runModerationTick({
        outboxRepo,
        imageRepo,
        storage,
        moderation: makeModerationPort('APPROVED'),
        workerId: 'w1',
      })

      expect(outboxRepo.markDone).toHaveBeenCalledWith('event-uuid')
    })
  })

  describe('DENIED decision', () => {
    it('deletes the object from quarantine', async () => {
      await runModerationTick({
        outboxRepo: makeOutboxRepo(),
        imageRepo,
        storage,
        moderation: makeModerationPort('DENIED'),
        workerId: 'w1',
      })

      expect(storage.deleteObjectIfExists).toHaveBeenCalledWith('quarantine/img-uuid')
    })

    it('sets image status to DENIED', async () => {
      await runModerationTick({
        outboxRepo: makeOutboxRepo(),
        imageRepo,
        storage,
        moderation: makeModerationPort('DENIED'),
        workerId: 'w1',
      })

      expect(imageRepo.updateStatus).toHaveBeenCalledWith('img-uuid', 'DENIED')
    })

    it('marks the outbox event as DONE', async () => {
      const outboxRepo = makeOutboxRepo()
      await runModerationTick({
        outboxRepo,
        imageRepo,
        storage,
        moderation: makeModerationPort('DENIED'),
        workerId: 'w1',
      })

      expect(outboxRepo.markDone).toHaveBeenCalledWith('event-uuid')
    })
  })

  describe('moderation failure', () => {
    it('sets image status to FAILED when moderation throws', async () => {
      const moderation: IModerationPort = {
        moderate: vi.fn().mockRejectedValue(new Error('API timeout')),
      }
      const outboxRepo = makeOutboxRepo()

      await runModerationTick({ outboxRepo, imageRepo, storage, moderation, workerId: 'w1' })

      expect(imageRepo.updateStatus).toHaveBeenCalledWith('img-uuid', 'FAILED')
    })

    it('marks the outbox event as FAILED when moderation throws', async () => {
      const moderation: IModerationPort = {
        moderate: vi.fn().mockRejectedValue(new Error('API timeout')),
      }
      const outboxRepo = makeOutboxRepo()

      await runModerationTick({ outboxRepo, imageRepo, storage, moderation, workerId: 'w1' })

      expect(outboxRepo.markFailed).toHaveBeenCalledWith('event-uuid')
    })
  })
})
