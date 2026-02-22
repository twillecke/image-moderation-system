import { describe, it, expect, vi, beforeEach } from 'vitest'
import { runReconcileTick } from '../reconcileWorker.js'
import type { IImageRepository } from '../../ports/IImageRepository.js'
import type { IStoragePort } from '../../ports/IStoragePort.js'
import type { IOutboxRepository } from '../../ports/IOutboxRepository.js'
import type { ImageRow } from '../../domain/image.js'
import type { TransactionSql } from 'postgres'
import { IMAGE_READY_FOR_MODERATION } from '../../domain/events/imageEvents.js'

function makeImageRow(overrides: Partial<ImageRow> = {}): ImageRow {
  return {
    id: 'img-uuid',
    object_key: 'quarantine/img-uuid',
    status: 'PROCESSING',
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

function makeImageRepo(stuckRows: ImageRow[] = []): IImageRepository {
  return {
    findStaleProcessing: vi.fn().mockResolvedValue(stuckRows),
    updateStatus: vi.fn().mockResolvedValue({}),
    updateStatusTx: vi.fn().mockResolvedValue({}),
    create: vi.fn(),
    findById: vi.fn(),
    findStaleUploading: vi.fn(),
    findFailed: vi.fn(),
  }
}

function makeStoragePort(quarantineExists = true): IStoragePort {
  return {
    headObject: vi.fn().mockResolvedValue({ exists: quarantineExists }),
    deleteObjectIfExists: vi.fn().mockResolvedValue(undefined),
    generatePresignedUploadUrl: vi.fn(),
    moveToPublic: vi.fn(),
    deleteObject: vi.fn(),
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

describe('runReconcileTick', () => {
  let sqlMock: ReturnType<typeof makeSqlMock>

  beforeEach(() => {
    sqlMock = makeSqlMock()
  })

  it('does nothing when no rows are stuck in PROCESSING', async () => {
    const imageRepo = makeImageRepo([])
    const storage = makeStoragePort()
    const outboxRepo = makeOutboxRepo()

    await runReconcileTick(sqlMock as never, imageRepo, storage, outboxRepo)

    expect(imageRepo.updateStatus).not.toHaveBeenCalled()
    expect(imageRepo.updateStatusTx).not.toHaveBeenCalled()
  })

  it('resets to PENDING via transaction when object is still in quarantine', async () => {
    const row = makeImageRow()
    const imageRepo = makeImageRepo([row])
    const storage = makeStoragePort(true) // object exists in quarantine
    const outboxRepo = makeOutboxRepo()

    await runReconcileTick(sqlMock as never, imageRepo, storage, outboxRepo)

    expect(sqlMock.begin).toHaveBeenCalledOnce()
    expect(imageRepo.updateStatusTx).toHaveBeenCalledWith(sqlMock._tx, 'img-uuid', 'PENDING')
    expect(outboxRepo.insertTx).toHaveBeenCalledWith(
      sqlMock._tx,
      expect.objectContaining({
        image_id: 'img-uuid',
        event_type: IMAGE_READY_FOR_MODERATION,
        payload: { imageId: 'img-uuid', objectKey: 'quarantine/img-uuid' },
      }),
    )
  })

  it('marks as FAILED when object is not in quarantine', async () => {
    const row = makeImageRow()
    const imageRepo = makeImageRepo([row])
    const storage = makeStoragePort(false) // object does NOT exist
    const outboxRepo = makeOutboxRepo()

    await runReconcileTick(sqlMock as never, imageRepo, storage, outboxRepo)

    expect(imageRepo.updateStatus).toHaveBeenCalledWith('img-uuid', 'FAILED')
    expect(sqlMock.begin).not.toHaveBeenCalled()
  })

  it('continues processing other rows when one fails', async () => {
    const rows = [
      makeImageRow({ id: 'a', object_key: 'quarantine/a' }),
      makeImageRow({ id: 'b', object_key: 'quarantine/b' }),
    ]
    const imageRepo = makeImageRepo(rows)
    const outboxRepo = makeOutboxRepo()
    const storage = makeStoragePort(true)
    vi.mocked(sqlMock.begin).mockRejectedValueOnce(new Error('tx error'))

    await runReconcileTick(sqlMock as never, imageRepo, storage, outboxRepo)

    expect(sqlMock.begin).toHaveBeenCalledTimes(2)
  })
})
