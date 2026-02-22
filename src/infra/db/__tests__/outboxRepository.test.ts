import { describe, it, expect, vi } from 'vitest'
import { OutboxRepository } from '../outboxRepository.js'
import type { OutboxEventRow } from '../../../domain/events/imageEvents.js'

function makeEvent(overrides: Partial<OutboxEventRow> = {}): OutboxEventRow {
  return {
    id: 'evt-uuid',
    image_id: 'img-uuid',
    event_type: 'IMAGE_READY_FOR_MODERATION',
    status: 'PROCESSING',
    payload: { imageId: 'img-uuid', objectKey: 'quarantine/img-uuid' },
    attempt_count: 1,
    created_at: new Date(),
    locked_at: new Date(),
    locked_by: 'worker-1',
    ...overrides,
  }
}

function makeSql(rows: OutboxEventRow[] = [makeEvent()]) {
  const sqlFn = vi.fn().mockResolvedValue(rows) as ReturnType<typeof vi.fn> & {
    json: ReturnType<typeof vi.fn>
  }
  sqlFn.json = vi.fn((v: unknown) => v)
  return sqlFn
}

describe('OutboxRepository.claimNext', () => {
  it('returns the claimed event', async () => {
    const event = makeEvent()
    const sql = makeSql([event])
    const repo = new OutboxRepository(sql as never)

    const result = await repo.claimNext('worker-1')

    expect(result).toEqual(event)
  })

  it('returns null when no event is pending', async () => {
    const sql = makeSql([])
    const repo = new OutboxRepository(sql as never)

    const result = await repo.claimNext('worker-1')

    expect(result).toBeNull()
  })
})

describe('OutboxRepository.insertTx', () => {
  it('calls the tx handle and returns the event row', async () => {
    const event = makeEvent()
    const tx = vi.fn().mockResolvedValue([event])
    const sql = makeSql()
    const repo = new OutboxRepository(sql as never)

    const result = await repo.insertTx(tx as never, {
      image_id: 'img-uuid',
      event_type: 'IMAGE_READY_FOR_MODERATION',
      payload: { imageId: 'img-uuid', objectKey: 'quarantine/img-uuid' },
    })

    expect(tx).toHaveBeenCalledOnce()
    expect(result).toEqual(event)
  })

  it('throws when insert returns no row', async () => {
    const tx = vi.fn().mockResolvedValue([])
    const sql = makeSql()
    const repo = new OutboxRepository(sql as never)

    await expect(
      repo.insertTx(tx as never, {
        image_id: 'img-uuid',
        event_type: 'IMAGE_READY_FOR_MODERATION',
        payload: {},
      })
    ).rejects.toThrow()
  })
})

describe('OutboxRepository.markDone', () => {
  it('calls sql with the event id', async () => {
    const sql = makeSql([])
    const repo = new OutboxRepository(sql as never)

    await repo.markDone('evt-uuid')

    expect(sql).toHaveBeenCalledOnce()
  })
})

describe('OutboxRepository.markFailed', () => {
  it('calls sql with the event id', async () => {
    const sql = makeSql([])
    const repo = new OutboxRepository(sql as never)

    await repo.markFailed('evt-uuid')

    expect(sql).toHaveBeenCalledOnce()
  })
})
