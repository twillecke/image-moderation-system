import type { ImageRow, ImageStatus } from '../domain/image.js'
import type { TransactionSql } from 'postgres'

export interface CreateImageInput {
  id: string
  object_key: string
  content_type?: string
}

export interface IImageRepository {
  create(input: CreateImageInput): Promise<ImageRow>
  findById(id: string): Promise<ImageRow | null>
  updateStatus(id: string, status: ImageStatus): Promise<ImageRow>
  updateStatusTx(tx: TransactionSql, id: string, status: ImageStatus): Promise<ImageRow>
  findStaleUploading(olderThanMinutes: number): Promise<ImageRow[]>
  findFailed(): Promise<ImageRow[]>
  findStaleProcessing(olderThanMinutes: number): Promise<ImageRow[]>
}
