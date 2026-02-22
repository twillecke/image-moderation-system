import type { FastifyPluginAsync } from 'fastify'
import type { InitiateUploadUseCase } from '../../useCases/initiateUpload.js'
import type { CompleteUploadUseCase } from '../../useCases/completeUpload.js'
import { NotFoundError, ConflictError } from '../../useCases/completeUpload.js'

interface RoutesDeps {
  initiateUpload: InitiateUploadUseCase
  completeUpload: CompleteUploadUseCase
}

interface PostImagesBody {
  content_type?: string
}

interface CompleteParams {
  id: string
}

export const imageRoutes: FastifyPluginAsync<RoutesDeps> = async (app, opts) => {
  app.post<{ Body: PostImagesBody }>('/images', {
    schema: {
      body: {
        type: 'object',
        properties: { content_type: { type: 'string' } },
        additionalProperties: false,
      },
    },
  }, async (req, reply) => {
    const result = await opts.initiateUpload.execute({
      contentType: req.body?.content_type,
    })
    return reply.status(201).send({
      id: result.image.id,
      status: result.image.status,
      upload_url: result.presignedUrl,
      object_key: result.image.object_key,
    })
  })

  app.post<{ Params: CompleteParams }>('/images/:id/complete', async (req, reply) => {
    try {
      const image = await opts.completeUpload.execute(req.params.id)
      return reply.status(200).send({ id: image.id, status: image.status })
    } catch (err) {
      if (err instanceof NotFoundError) return reply.status(404).send({ error: err.message })
      if (err instanceof ConflictError) return reply.status(409).send({ error: err.message })
      throw err
    }
  })
}
