export interface PresignedUploadResult {
  presignedUrl: string
  objectKey: string
}

export interface ObjectMetadata {
  exists: boolean
  size?: number
  contentType?: string
}

export interface IStoragePort {
  generatePresignedUploadUrl(objectKey: string, contentType?: string): Promise<PresignedUploadResult>
  headObject(objectKey: string): Promise<ObjectMetadata>
  moveToPublic(objectKey: string): Promise<string>
  deleteObject(objectKey: string): Promise<void>
  deleteObjectIfExists(objectKey: string): Promise<void>
}
