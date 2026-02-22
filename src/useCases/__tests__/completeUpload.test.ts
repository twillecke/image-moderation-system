import { describe, it, expect, vi, beforeEach } from 'vitest'
import { CompleteUploadUseCase, NotFoundError, ConflictError } from '../completeUpload.js'
import type { IImageRepository } from '../../ports/IImageRepository.js'
import type { IStoragePort } from '../../ports/IStoragePort.js'
import type { IOutboxRepository } from '../../ports/IOutboxRepository.js'
import type { ImageRow } from '../../domain/image.js'
import type { TransactionSql } from 'postgres'
import { IMAGE_READY_FOR_MODERATION } from '../../domain/events/imageEvents.js'

// A minimal sql mock that executes the transaction callback synchronously
// with a fake tx object
function makeSqlMock() {
  const tx = {} as TransactionSql
  const sql = {
    begin: vi.fn().mockImplementation(async (cb: (tx: TransactionSql) => Promise<void>) => {
      await cb(tx)
    }),
    _tx: tx,
  }
  return sql
}

function makeImageRow(overrides: Partial<ImageRow> = {}): ImageRow {
  return {
    id: 'img-uuid',
    object_key: 'quarantine/img-uuid',
    status: 'UPLOADING',
    content_type: null,
    size_bytes: null,
    created_at: new Date(),
    updated_at: new Date(),
    moderated_at: null,
    denial_reason: null,
    ...overrides,
  }
}

function makeImageRepo(row: ImageRow | null): IImageRepository {
  return {
    findById: vi.fn().mockResolvedValue(row),
    updateStatusTx: vi.fn().mockImplementation(async (_tx, _id, status) =>
      makeImageRow({ status })
    ),
    create: vi.fn(),
    updateStatus: vi.fn(),
    findStaleUploading: vi.fn(),
    findFailed: vi.fn(),
    findStaleProcessing: vi.fn(),
  }
}

function makeStoragePort(exists = true): IStoragePort {
  return {
    headObject: vi.fn().mockResolvedValue({ exists }),
    generatePresignedUploadUrl: vi.fn(),
    moveToPublic: vi.fn(),
    deleteObject: vi.fn(),
    deleteObjectIfExists: vi.fn(),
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

describe('CompleteUploadUseCase', () => {
  let sqlMock: ReturnType<typeof makeSqlMock>

  beforeEach(() => {
    sqlMock = makeSqlMock()
  })

  it('returns the updated image with status PENDING on success', async () => {
    const row = makeImageRow({ status: 'UPLOADING' })
    const useCase = new CompleteUploadUseCase(
      sqlMock as never,
      makeImageRepo(row),
      makeOutboxRepo(),
      makeStoragePort(true),
    )

    const result = await useCase.execute('img-uuid')

    expect(result.status).toBe('PENDING')
  })

  it('throws NotFoundError when image does not exist', async () => {
    const useCase = new CompleteUploadUseCase(
      sqlMock as never,
      makeImageRepo(null),
      makeOutboxRepo(),
      makeStoragePort(),
    )

    await expect(useCase.execute('missing-id')).rejects.toThrow(NotFoundError)
  })

  it('throws ConflictError when object does not exist in GCS', async () => {
    const row = makeImageRow({ status: 'UPLOADING' })
    const useCase = new CompleteUploadUseCase(
      sqlMock as never,
      makeImageRepo(row),
      makeOutboxRepo(),
      makeStoragePort(false),
    )

    await expect(useCase.execute('img-uuid')).rejects.toThrow(ConflictError)
  })

  it('throws ConflictError on invalid state transition (image not in UPLOADING status)', async () => {
    const row = makeImageRow({ status: 'PENDING' })
    const useCase = new CompleteUploadUseCase(
      sqlMock as never,
      makeImageRepo(row),
      makeOutboxRepo(),
      makeStoragePort(true),
    )

    // PENDING → PENDING is an invalid transition; wrapped as ConflictError
    await expect(useCase.execute('img-uuid')).rejects.toThrow(ConflictError)
  })

  it('calls updateStatusTx and insertTx within the same transaction', async () => {
    const row = makeImageRow()
    const imageRepo = makeImageRepo(row)
    const outboxRepo = makeOutboxRepo()
    const useCase = new CompleteUploadUseCase(
      sqlMock as never,
      imageRepo,
      outboxRepo,
      makeStoragePort(true),
    )

    await useCase.execute('img-uuid')

    expect(sqlMock.begin).toHaveBeenCalledOnce()
    const tx = sqlMock._tx
    expect(imageRepo.updateStatusTx).toHaveBeenCalledWith(tx, 'img-uuid', 'PENDING')
    expect(outboxRepo.insertTx).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({
        image_id: 'img-uuid',
        event_type: IMAGE_READY_FOR_MODERATION,
      }),
    )
  })

  it('outbox payload contains imageId and objectKey', async () => {
    const row = makeImageRow({ id: 'img-uuid', object_key: 'quarantine/img-uuid' })
    const outboxRepo = makeOutboxRepo()
    const useCase = new CompleteUploadUseCase(
      sqlMock as never,
      makeImageRepo(row),
      outboxRepo,
      makeStoragePort(true),
    )

    await useCase.execute('img-uuid')

    expect(outboxRepo.insertTx).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        payload: { imageId: 'img-uuid', objectKey: 'quarantine/img-uuid' },
      }),
    )
  })
})
