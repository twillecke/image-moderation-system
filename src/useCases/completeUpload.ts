import type { Sql } from '../infra/db/client.js'
import type { IImageRepository } from '../ports/IImageRepository.js'
import type { IOutboxRepository } from '../ports/IOutboxRepository.js'
import type { IStoragePort } from '../ports/IStoragePort.js'
import type { ImageRow } from '../domain/image.js'
import { assertTransition } from '../domain/image.js'
import { IMAGE_READY_FOR_MODERATION } from '../domain/events/imageEvents.js'
import type { TransactionSql } from 'postgres'

export class NotFoundError extends Error {
  constructor(msg: string) {
    super(msg)
    this.name = 'NotFoundError'
  }
}

export class ConflictError extends Error {
  constructor(msg: string) {
    super(msg)
    this.name = 'ConflictError'
  }
}

export class CompleteUploadUseCase {
  constructor(
    private readonly sql: Sql,
    private readonly imageRepo: IImageRepository,
    private readonly outboxRepo: IOutboxRepository,
    private readonly storage: IStoragePort,
  ) {}

  async execute(imageId: string): Promise<ImageRow> {
    const image = await this.imageRepo.findById(imageId)
    if (!image) throw new NotFoundError(`Image ${imageId} not found`)

    try {
      assertTransition(image.status, 'PENDING')
    } catch (e) {
      throw new ConflictError((e as Error).message)
    }

    const meta = await this.storage.headObject(image.object_key)
    if (!meta.exists) {
      throw new ConflictError(`Object ${image.object_key} not found in quarantine bucket`)
    }

    let updatedImage!: ImageRow
    await this.sql.begin(async (tx: TransactionSql) => {
      updatedImage = await this.imageRepo.updateStatusTx(tx, imageId, 'PENDING')
      await this.outboxRepo.insertTx(tx, {
        image_id: imageId,
        event_type: IMAGE_READY_FOR_MODERATION,
        payload: { imageId, objectKey: image.object_key },
      })
    })

    return updatedImage
  }
}
