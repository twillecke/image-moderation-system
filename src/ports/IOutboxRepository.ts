import type { OutboxEventRow } from '../domain/events/imageEvents.js'
import type { TransactionSql } from 'postgres'

export interface InsertOutboxEventInput {
  image_id: string
  event_type: string
  payload: Record<string, unknown>
}

export interface IOutboxRepository {
  insertTx(tx: TransactionSql, input: InsertOutboxEventInput): Promise<OutboxEventRow>
  claimNext(workerId: string): Promise<OutboxEventRow | null>
  markDone(id: string): Promise<void>
  markFailed(id: string): Promise<void>
}
