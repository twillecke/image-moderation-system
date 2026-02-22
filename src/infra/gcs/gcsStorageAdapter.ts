import { Storage } from '@google-cloud/storage'
import type { IStoragePort, PresignedUploadResult, ObjectMetadata } from '../../ports/IStoragePort.js'

const QUARANTINE_BUCKET = process.env['GCS_QUARANTINE_BUCKET'] ?? ''
const PUBLIC_BUCKET     = process.env['GCS_PUBLIC_BUCKET'] ?? ''
const PRESIGN_EXPIRY_MS = 15 * 60 * 1000

export class GcsStorageAdapter implements IStoragePort {
  private readonly storage = new Storage()

  async generatePresignedUploadUrl(
    objectKey: string,
    contentType = 'application/octet-stream',
  ): Promise<PresignedUploadResult> {
    const [presignedUrl] = await this.storage
      .bucket(QUARANTINE_BUCKET)
      .file(objectKey)
      .getSignedUrl({
        action: 'write',
        expires: Date.now() + PRESIGN_EXPIRY_MS,
        contentType,
      })
    return { presignedUrl, objectKey }
  }

  async headObject(objectKey: string): Promise<ObjectMetadata> {
    const file = this.storage.bucket(QUARANTINE_BUCKET).file(objectKey)
    const [exists] = await file.exists()
    if (!exists) return { exists: false }
    const [metadata] = await file.getMetadata()
    return {
      exists: true,
      size: Number(metadata['size'] ?? 0),
      contentType: (metadata['contentType'] as string | undefined) ?? undefined,
    }
  }

  async moveToPublic(objectKey: string): Promise<string> {
    const sourceFile = this.storage.bucket(QUARANTINE_BUCKET).file(objectKey)
    await sourceFile.copy(this.storage.bucket(PUBLIC_BUCKET).file(objectKey))
    await sourceFile.delete()
    return objectKey
  }

  async deleteObject(objectKey: string): Promise<void> {
    await this.storage.bucket(QUARANTINE_BUCKET).file(objectKey).delete()
  }

  async deleteObjectIfExists(objectKey: string): Promise<void> {
    const file = this.storage.bucket(QUARANTINE_BUCKET).file(objectKey)
    const [exists] = await file.exists()
    if (exists) await file.delete()
  }
}
