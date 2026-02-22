import type { Sql } from './client.js'
import type { IOutboxRepository, InsertOutboxEventInput } from '../../ports/IOutboxRepository.js'
import type { OutboxEventRow } from '../../domain/events/imageEvents.js'
import type { TransactionSql } from 'postgres'

export class OutboxRepository implements IOutboxRepository {
  constructor(private readonly sql: Sql) {}

  async insertTx(tx: TransactionSql, input: InsertOutboxEventInput): Promise<OutboxEventRow> {
    const [row] = await tx<OutboxEventRow[]>`
      INSERT INTO outbox_events (image_id, event_type, payload)
      VALUES (${input.image_id}, ${input.event_type}, ${this.sql.json(input.payload)})
      RETURNING *
    `
    if (!row) throw new Error('Outbox insert returned no row')
    return row
  }

  async claimNext(workerId: string): Promise<OutboxEventRow | null> {
    const [row] = await this.sql<OutboxEventRow[]>`
      UPDATE outbox_events
      SET
        status        = 'PROCESSING',
        locked_at     = now(),
        locked_by     = ${workerId},
        attempt_count = attempt_count + 1
      WHERE id = (
        SELECT id FROM outbox_events
        WHERE status = 'PENDING'
        ORDER BY created_at ASC
        FOR UPDATE SKIP LOCKED
        LIMIT 1
      )
      RETURNING *
    `
    return row ?? null
  }

  async markDone(id: string): Promise<void> {
    await this.sql`
      UPDATE outbox_events SET status = 'DONE' WHERE id = ${id}
    `
  }

  async markFailed(id: string): Promise<void> {
    await this.sql`
      UPDATE outbox_events
      SET status = 'FAILED', locked_at = NULL, locked_by = NULL
      WHERE id = ${id}
    `
  }
}
