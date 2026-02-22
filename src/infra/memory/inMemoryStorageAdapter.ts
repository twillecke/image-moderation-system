import type { IStoragePort, ObjectMetadata, PresignedUploadResult } from '../../ports/IStoragePort.js'

export class InMemoryStorageAdapter implements IStoragePort {
  readonly quarantine = new Set<string>()
  readonly publicBucket = new Set<string>()

  async generatePresignedUploadUrl(objectKey: string, _contentType?: string): Promise<PresignedUploadResult> {
    // Simulate the client completing the upload so headObject returns exists:true
    this.quarantine.add(objectKey)
    return { presignedUrl: `http://localhost/fake-upload/${objectKey}`, objectKey }
  }

  async headObject(objectKey: string): Promise<ObjectMetadata> {
    return { exists: this.quarantine.has(objectKey) }
  }

  async moveToPublic(objectKey: string): Promise<string> {
    this.quarantine.delete(objectKey)
    this.publicBucket.add(objectKey)
    return objectKey
  }

  async deleteObject(objectKey: string): Promise<void> {
    this.quarantine.delete(objectKey)
  }

  async deleteObjectIfExists(objectKey: string): Promise<void> {
    this.quarantine.delete(objectKey)
  }
}
