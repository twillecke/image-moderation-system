import { describe, it, expect, vi } from 'vitest'
import { InitiateUploadUseCase } from '../initiateUpload.js'
import type { IImageRepository } from '../../ports/IImageRepository.js'
import type { IStoragePort } from '../../ports/IStoragePort.js'
import type { ImageRow } from '../../domain/image.js'

function makeImageRow(overrides: Partial<ImageRow> = {}): ImageRow {
  return {
    id: 'test-uuid',
    object_key: 'quarantine/test-uuid',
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

function makeImageRepo(row: ImageRow): IImageRepository {
  return {
    create: vi.fn().mockResolvedValue(row),
    findById: vi.fn(),
    updateStatus: vi.fn(),
    updateStatusTx: vi.fn(),
    findStaleUploading: vi.fn(),
    findFailed: vi.fn(),
    findStaleProcessing: vi.fn(),
  }
}

function makeStoragePort(presignedUrl = 'https://storage.example.com/presigned'): IStoragePort {
  return {
    generatePresignedUploadUrl: vi.fn().mockResolvedValue({
      presignedUrl,
      objectKey: 'quarantine/test-uuid',
    }),
    headObject: vi.fn(),
    moveToPublic: vi.fn(),
    deleteObject: vi.fn(),
    deleteObjectIfExists: vi.fn(),
  }
}

describe('InitiateUploadUseCase', () => {
  it('creates a DB row before calling storage', async () => {
    const row = makeImageRow()
    const imageRepo = makeImageRepo(row)
    const storage = makeStoragePort()

    const useCase = new InitiateUploadUseCase(imageRepo, storage)
    await useCase.execute({})

    expect(imageRepo.create).toHaveBeenCalledOnce()
    // create is called before generatePresignedUploadUrl
    const createOrder = vi.mocked(imageRepo.create).mock.invocationCallOrder[0]!
    const presignOrder = vi.mocked(storage.generatePresignedUploadUrl).mock.invocationCallOrder[0]!
    expect(createOrder).toBeLessThan(presignOrder)
  })

  it('returns the created image and the presigned URL', async () => {
    const row = makeImageRow()
    const presignedUrl = 'https://storage.example.com/presigned'
    const useCase = new InitiateUploadUseCase(makeImageRepo(row), makeStoragePort(presignedUrl))

    const result = await useCase.execute({})

    expect(result.image).toEqual(row)
    expect(result.presignedUrl).toBe(presignedUrl)
  })

  it('sets status to UPLOADING on the created row', async () => {
    const row = makeImageRow({ status: 'UPLOADING' })
    const useCase = new InitiateUploadUseCase(makeImageRepo(row), makeStoragePort())

    const result = await useCase.execute({})

    expect(result.image.status).toBe('UPLOADING')
  })

  it('passes content_type to both create and storage', async () => {
    const row = makeImageRow({ content_type: 'image/jpeg' })
    const imageRepo = makeImageRepo(row)
    const storage = makeStoragePort()
    const useCase = new InitiateUploadUseCase(imageRepo, storage)

    await useCase.execute({ contentType: 'image/jpeg' })

    expect(imageRepo.create).toHaveBeenCalledWith(
      expect.objectContaining({ content_type: 'image/jpeg' })
    )
    expect(storage.generatePresignedUploadUrl).toHaveBeenCalledWith(
      expect.any(String),
      'image/jpeg'
    )
  })

  it('generates a unique object_key with quarantine/ prefix', async () => {
    const storage = makeStoragePort()
    const imageRepo = makeImageRepo(makeImageRow())
    const useCase = new InitiateUploadUseCase(imageRepo, storage)

    await useCase.execute({})

    const createCall = vi.mocked(imageRepo.create).mock.calls[0]![0]
    expect(createCall.object_key).toMatch(/^quarantine\//)
  })
})
