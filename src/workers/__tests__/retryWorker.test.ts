import { describe, it, expect, vi, beforeEach } from 'vitest'
import { runRetryTick } from '../retryWorker.js'
import type { IImageRepository } from '../../ports/IImageRepository.js'
import type { IOutboxRepository } from '../../ports/IOutboxRepository.js'
import type { ImageRow } from '../../domain/image.js'
import type { TransactionSql } from 'postgres'
import { IMAGE_READY_FOR_MODERATION } from '../../domain/events/imageEvents.js'

function makeImageRow(overrides: Partial<ImageRow> = {}): ImageRow {
  return {
    id: 'img-uuid',
    object_key: 'quarantine/img-uuid',
    status: 'FAILED',
    content_type: null,
    size_bytes: null,
    created_at: new Date(),
    updated_at: new Date(),
    moderated_at: null,
    denial_reason: null,
    ...overrides,
  }
}

function makeSqlMock() {
  const tx = {} as TransactionSql
  return {
    begin: vi.fn().mockImplementation(async (cb: (tx: TransactionSql) => Promise<void>) => {
      await cb(tx)
    }),
    _tx: tx,
  }
}

function makeImageRepo(failedRows: ImageRow[] = []): IImageRepository {
  return {
    findFailed: vi.fn().mockResolvedValue(failedRows),
    updateStatusTx: vi.fn().mockResolvedValue({}),
    create: vi.fn(),
    findById: vi.fn(),
    updateStatus: vi.fn(),
    findStaleUploading: vi.fn(),
    findStaleProcessing: vi.fn(),
  }
}

function makeOutboxRepo(): IOutboxRepository {
  return {
    insertTx: vi.fn().mockResolvedValue({}),
    claimNext: vi.fn(),
    markDone: vi.fn(),
    markFailed: vi.fn(),
  }
}

describe('runRetryTick', () => {
  let sqlMock: ReturnType<typeof makeSqlMock>

  beforeEach(() => {
    sqlMock = makeSqlMock()
  })

  it('does nothing when there are no failed images', async () => {
    const imageRepo = makeImageRepo([])
    const outboxRepo = makeOutboxRepo()

    await runRetryTick(sqlMock as never, imageRepo, outboxRepo)

    expect(imageRepo.updateStatusTx).not.toHaveBeenCalled()
    expect(outboxRepo.insertTx).not.toHaveBeenCalled()
  })

  it('transitions FAILED image to PENDING inside a transaction', async () => {
    const row = makeImageRow()
    const imageRepo = makeImageRepo([row])
    const outboxRepo = makeOutboxRepo()

    await runRetryTick(sqlMock as never, imageRepo, outboxRepo)

    expect(sqlMock.begin).toHaveBeenCalledOnce()
    expect(imageRepo.updateStatusTx).toHaveBeenCalledWith(
      sqlMock._tx,
      'img-uuid',
      'PENDING',
    )
  })

  it('inserts a new outbox event inside the same transaction', async () => {
    const row = makeImageRow({ id: 'img-uuid', object_key: 'quarantine/img-uuid' })
    const imageRepo = makeImageRepo([row])
    const outboxRepo = makeOutboxRepo()

    await runRetryTick(sqlMock as never, imageRepo, outboxRepo)

    expect(outboxRepo.insertTx).toHaveBeenCalledWith(
      sqlMock._tx,
      expect.objectContaining({
        image_id: 'img-uuid',
        event_type: IMAGE_READY_FOR_MODERATION,
        payload: { imageId: 'img-uuid', objectKey: 'quarantine/img-uuid' },
      }),
    )
  })

  it('processes all failed images', async () => {
    const rows = [
      makeImageRow({ id: 'a', object_key: 'quarantine/a' }),
      makeImageRow({ id: 'b', object_key: 'quarantine/b' }),
    ]
    const imageRepo = makeImageRepo(rows)
    const outboxRepo = makeOutboxRepo()

    await runRetryTick(sqlMock as never, imageRepo, outboxRepo)

    expect(sqlMock.begin).toHaveBeenCalledTimes(2)
    expect(imageRepo.updateStatusTx).toHaveBeenCalledWith(expect.anything(), 'a', 'PENDING')
    expect(imageRepo.updateStatusTx).toHaveBeenCalledWith(expect.anything(), 'b', 'PENDING')
  })

  it('continues processing other images when one re-queue fails', async () => {
    const rows = [
      makeImageRow({ id: 'a', object_key: 'quarantine/a' }),
      makeImageRow({ id: 'b', object_key: 'quarantine/b' }),
    ]
    const imageRepo = makeImageRepo(rows)
    const outboxRepo = makeOutboxRepo()
    // First call to begin throws
    vi.mocked(sqlMock.begin).mockRejectedValueOnce(new Error('tx error'))

    await runRetryTick(sqlMock as never, imageRepo, outboxRepo)

    // Second image should still be attempted
    expect(sqlMock.begin).toHaveBeenCalledTimes(2)
  })
})
