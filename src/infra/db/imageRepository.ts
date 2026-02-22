import type { Sql } from './client.js'
import type { IImageRepository, CreateImageInput } from '../../ports/IImageRepository.js'
import type { ImageRow, ImageStatus } from '../../domain/image.js'
import type { TransactionSql } from 'postgres'

export class ImageRepository implements IImageRepository {
  constructor(private readonly sql: Sql) {}

  async create(input: CreateImageInput): Promise<ImageRow> {
    const [row] = await this.sql<ImageRow[]>`
      INSERT INTO images (id, object_key, content_type)
      VALUES (${input.id}, ${input.object_key}, ${input.content_type ?? null})
      RETURNING *
    `
    if (!row) throw new Error('Insert returned no row')
    return row
  }

  async findById(id: string): Promise<ImageRow | null> {
    const [row] = await this.sql<ImageRow[]>`
      SELECT * FROM images WHERE id = ${id}
    `
    return row ?? null
  }

  async updateStatus(id: string, status: ImageStatus): Promise<ImageRow> {
    const [row] = await this.sql<ImageRow[]>`
      UPDATE images
      SET status = ${status}, updated_at = now()
      WHERE id = ${id}
      RETURNING *
    `
    if (!row) throw new Error(`Image ${id} not found`)
    return row
  }

  async updateStatusTx(tx: TransactionSql, id: string, status: ImageStatus): Promise<ImageRow> {
    const [row] = await tx<ImageRow[]>`
      UPDATE images
      SET status = ${status}, updated_at = now()
      WHERE id = ${id}
      RETURNING *
    `
    if (!row) throw new Error(`Image ${id} not found`)
    return row
  }

  async findStaleUploading(olderThanMinutes: number): Promise<ImageRow[]> {
    return this.sql<ImageRow[]>`
      SELECT * FROM images
      WHERE status = 'UPLOADING'
        AND created_at < now() - (${olderThanMinutes} || ' minutes')::interval
    `
  }

  async findFailed(): Promise<ImageRow[]> {
    return this.sql<ImageRow[]>`
      SELECT * FROM images
      WHERE status = 'FAILED'
      ORDER BY updated_at ASC
      LIMIT 50
    `
  }

  async findStaleProcessing(olderThanMinutes: number): Promise<ImageRow[]> {
    return this.sql<ImageRow[]>`
      SELECT * FROM images
      WHERE status = 'PROCESSING'
        AND updated_at < now() - (${olderThanMinutes} || ' minutes')::interval
    `
  }
}
