import { describe, it, expect, vi } from 'vitest'
import { runCleanupTick } from '../cleanupWorker.js'
import type { IImageRepository } from '../../ports/IImageRepository.js'
import type { IStoragePort } from '../../ports/IStoragePort.js'
import type { ImageRow } from '../../domain/image.js'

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

function makeImageRepo(staleRows: ImageRow[] = []): IImageRepository {
  return {
    findStaleUploading: vi.fn().mockResolvedValue(staleRows),
    updateStatus: vi.fn().mockResolvedValue({}),
    create: vi.fn(),
    findById: vi.fn(),
    updateStatusTx: vi.fn(),
    findFailed: vi.fn(),
    findStaleProcessing: vi.fn(),
  }
}

function makeStoragePort(): IStoragePort {
  return {
    deleteObjectIfExists: vi.fn().mockResolvedValue(undefined),
    generatePresignedUploadUrl: vi.fn(),
    headObject: vi.fn(),
    moveToPublic: vi.fn(),
    deleteObject: vi.fn(),
  }
}

describe('runCleanupTick', () => {
  it('does nothing when there are no stale rows', async () => {
    const imageRepo = makeImageRepo([])
    const storage = makeStoragePort()

    await runCleanupTick(imageRepo, storage)

    expect(storage.deleteObjectIfExists).not.toHaveBeenCalled()
    expect(imageRepo.updateStatus).not.toHaveBeenCalled()
  })

  it('queries stale UPLOADING rows with the configured threshold', async () => {
    const imageRepo = makeImageRepo([])
    const storage = makeStoragePort()

    await runCleanupTick(imageRepo, storage, 45)

    expect(imageRepo.findStaleUploading).toHaveBeenCalledWith(45)
  })

  it('deletes the object before updating status', async () => {
    const row = makeImageRow()
    const imageRepo = makeImageRepo([row])
    const storage = makeStoragePort()

    await runCleanupTick(imageRepo, storage)

    const deleteOrder = vi.mocked(storage.deleteObjectIfExists).mock.invocationCallOrder[0]!
    const updateOrder = vi.mocked(imageRepo.updateStatus).mock.invocationCallOrder[0]!
    expect(deleteOrder).toBeLessThan(updateOrder)
  })

  it('sets status to DENIED for each stale row', async () => {
    const rows = [
      makeImageRow({ id: 'a', object_key: 'quarantine/a' }),
      makeImageRow({ id: 'b', object_key: 'quarantine/b' }),
    ]
    const imageRepo = makeImageRepo(rows)
    const storage = makeStoragePort()

    await runCleanupTick(imageRepo, storage)

    expect(imageRepo.updateStatus).toHaveBeenCalledWith('a', 'DENIED')
    expect(imageRepo.updateStatus).toHaveBeenCalledWith('b', 'DENIED')
  })

  it('continues processing other rows when one fails', async () => {
    const rows = [
      makeImageRow({ id: 'a', object_key: 'quarantine/a' }),
      makeImageRow({ id: 'b', object_key: 'quarantine/b' }),
    ]
    const imageRepo = makeImageRepo(rows)
    const storage = makeStoragePort()
    vi.mocked(storage.deleteObjectIfExists).mockRejectedValueOnce(new Error('GCS error'))

    await runCleanupTick(imageRepo, storage)

    // Row 'b' should still be processed even though 'a' failed
    expect(imageRepo.updateStatus).toHaveBeenCalledWith('b', 'DENIED')
  })
})
