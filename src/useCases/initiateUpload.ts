import { randomUUID } from 'node:crypto'
import type { IImageRepository } from '../ports/IImageRepository.js'
import type { IStoragePort } from '../ports/IStoragePort.js'
import type { ImageRow } from '../domain/image.js'

export interface InitiateUploadInput {
  contentType?: string
}

export interface InitiateUploadResult {
  image: ImageRow
  presignedUrl: string
}

export class InitiateUploadUseCase {
  constructor(
    private readonly imageRepo: IImageRepository,
    private readonly storage: IStoragePort,
  ) {}

  async execute(input: InitiateUploadInput): Promise<InitiateUploadResult> {
    const id = randomUUID()
    const objectKey = `quarantine/${id}`

    const image = await this.imageRepo.create({
      id,
      object_key: objectKey,
      content_type: input.contentType,
    })

    const { presignedUrl } = await this.storage.generatePresignedUploadUrl(
      objectKey,
      input.contentType,
    )

    return { image, presignedUrl }
  }
}
