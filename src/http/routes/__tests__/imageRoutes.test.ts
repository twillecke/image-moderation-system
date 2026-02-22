import { describe, it, expect, vi } from 'vitest'
import fastify from 'fastify'
import { imageRoutes } from '../imageRoutes.js'
import { NotFoundError, ConflictError } from '../../../useCases/completeUpload.js'
import type { InitiateUploadUseCase } from '../../../useCases/initiateUpload.js'
import type { CompleteUploadUseCase } from '../../../useCases/completeUpload.js'
import type { ImageRow } from '../../../domain/image.js'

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

async function buildApp(
  initiateUpload: Pick<InitiateUploadUseCase, 'execute'>,
  completeUpload: Pick<CompleteUploadUseCase, 'execute'>,
) {
  const app = fastify()
  await app.register(imageRoutes, {
    initiateUpload: initiateUpload as InitiateUploadUseCase,
    completeUpload: completeUpload as CompleteUploadUseCase,
  })
  return app
}

describe('POST /images', () => {
  it('returns 201 with id, status, upload_url, object_key', async () => {
    const row = makeImageRow()
    const initiateUpload = {
      execute: vi.fn().mockResolvedValue({
        image: row,
        presignedUrl: 'https://storage.example.com/presigned',
      }),
    }
    const app = await buildApp(initiateUpload, { execute: vi.fn() })

    const res = await app.inject({ method: 'POST', url: '/images', body: {} })

    expect(res.statusCode).toBe(201)
    const body = res.json()
    expect(body).toMatchObject({
      id: 'img-uuid',
      status: 'UPLOADING',
      upload_url: 'https://storage.example.com/presigned',
      object_key: 'quarantine/img-uuid',
    })
  })

  it('forwards content_type from request body to use case', async () => {
    const initiateUpload = {
      execute: vi.fn().mockResolvedValue({
        image: makeImageRow(),
        presignedUrl: 'https://example.com',
      }),
    }
    const app = await buildApp(initiateUpload, { execute: vi.fn() })

    await app.inject({
      method: 'POST',
      url: '/images',
      body: { content_type: 'image/png' },
    })

    expect(initiateUpload.execute).toHaveBeenCalledWith({ contentType: 'image/png' })
  })
})

describe('POST /images/:id/complete', () => {
  it('returns 200 with id and PENDING status on success', async () => {
    const row = makeImageRow({ status: 'PENDING' })
    const completeUpload = { execute: vi.fn().mockResolvedValue(row) }
    const app = await buildApp({ execute: vi.fn() }, completeUpload)

    const res = await app.inject({ method: 'POST', url: '/images/img-uuid/complete' })

    expect(res.statusCode).toBe(200)
    expect(res.json()).toMatchObject({ id: 'img-uuid', status: 'PENDING' })
  })

  it('returns 404 when NotFoundError is thrown', async () => {
    const completeUpload = {
      execute: vi.fn().mockRejectedValue(new NotFoundError('not found')),
    }
    const app = await buildApp({ execute: vi.fn() }, completeUpload)

    const res = await app.inject({ method: 'POST', url: '/images/missing/complete' })

    expect(res.statusCode).toBe(404)
    expect(res.json()).toMatchObject({ error: 'not found' })
  })

  it('returns 409 when ConflictError is thrown', async () => {
    const completeUpload = {
      execute: vi.fn().mockRejectedValue(new ConflictError('object missing')),
    }
    const app = await buildApp({ execute: vi.fn() }, completeUpload)

    const res = await app.inject({ method: 'POST', url: '/images/img-uuid/complete' })

    expect(res.statusCode).toBe(409)
    expect(res.json()).toMatchObject({ error: 'object missing' })
  })

  it('passes the id param to the use case', async () => {
    const completeUpload = {
      execute: vi.fn().mockResolvedValue(makeImageRow({ status: 'PENDING' })),
    }
    const app = await buildApp({ execute: vi.fn() }, completeUpload)

    await app.inject({ method: 'POST', url: '/images/specific-id/complete' })

    expect(completeUpload.execute).toHaveBeenCalledWith('specific-id')
  })
})
