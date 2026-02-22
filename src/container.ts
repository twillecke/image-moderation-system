import { createSql, type Sql } from './infra/db/client.js'
import { ImageRepository } from './infra/db/imageRepository.js'
import { OutboxRepository } from './infra/db/outboxRepository.js'
import { GcsStorageAdapter } from './infra/gcs/gcsStorageAdapter.js'
import { InMemoryStorageAdapter } from './infra/memory/inMemoryStorageAdapter.js'
import { ConfigurableModerationAdapter } from './infra/memory/configurableModerationAdapter.js'
import { MockModerationAdapter } from './infra/moderation/mockModerationAdapter.js'
import { InitiateUploadUseCase } from './useCases/initiateUpload.js'
import { CompleteUploadUseCase } from './useCases/completeUpload.js'
import type { IStoragePort } from './ports/IStoragePort.js'
import type { IModerationPort } from './ports/IModerationPort.js'

export interface Container {
  sql: Sql
  imageRepo: ImageRepository
  outboxRepo: OutboxRepository
  storage: IStoragePort
  moderation: IModerationPort
  initiateUpload: InitiateUploadUseCase
  completeUpload: CompleteUploadUseCase
}

function isProduction(): boolean {
  return process.env['NODE_ENV'] === 'production'
}

export function buildContainer(): Container {
  const sql = createSql()
  const imageRepo = new ImageRepository(sql)
  const outboxRepo = new OutboxRepository(sql)

  const storage: IStoragePort = isProduction()
    ? new GcsStorageAdapter()
    : new InMemoryStorageAdapter()

  const moderation: IModerationPort = isProduction()
    ? new MockModerationAdapter()         // swap for real moderation API when ready
    : new ConfigurableModerationAdapter() // always APPROVED by default in dev/test

  return {
    sql,
    imageRepo,
    outboxRepo,
    storage,
    moderation,
    initiateUpload: new InitiateUploadUseCase(imageRepo, storage),
    completeUpload: new CompleteUploadUseCase(sql, imageRepo, outboxRepo, storage),
  }
}
