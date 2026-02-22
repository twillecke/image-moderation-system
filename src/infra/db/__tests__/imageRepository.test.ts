import { describe, it, expect, vi } from 'vitest'
import { ImageRepository } from '../imageRepository.js'
import type { ImageRow } from '../../../domain/image.js'

function makeRow(overrides: Partial<ImageRow> = {}): ImageRow {
  return {
    id: 'img-uuid',
    object_key: 'quarantine/img-uuid',
    status: 'UPLOADING',
    content_type: null,
    size_bytes: null,
    created_at: new Date(),
    updated_at: new Date(),
    moderated_at: null,
    denial_reason: null,
    ...overrides,
  }
}

// Build a minimal postgres sql mock.
// The tagged-template function is called as sql`...` which in JS resolves to sql([strings], ...values).
// We return an array (like postgres.js result rows) by default.
function makeSql(rows: ImageRow[] = [makeRow()]) {
  // postgres.js sql is both a function and has methods like sql.begin, sql.json, etc.
  const sqlFn = vi.fn().mockResolvedValue(rows) as ReturnType<typeof vi.fn> & {
    begin: ReturnType<typeof vi.fn>
    json: ReturnType<typeof vi.fn>
  }
  sqlFn.begin = vi.fn()
  sqlFn.json = vi.fn((v: unknown) => v)
  return sqlFn
}

describe('ImageRepository.create', () => {
  it('returns the inserted row', async () => {
    const row = makeRow()
    const sql = makeSql([row])
    const repo = new ImageRepository(sql as never)

    const result = await repo.create({ id: 'img-uuid', object_key: 'quarantine/img-uuid' })

    expect(result).toEqual(row)
  })

  it('throws when insert returns no row', async () => {
    const sql = makeSql([])
    const repo = new ImageRepository(sql as never)

    await expect(repo.create({ id: 'x', object_key: 'y' })).rejects.toThrow()
  })
})

describe('ImageRepository.findById', () => {
  it('returns the row when found', async () => {
    const row = makeRow()
    const sql = makeSql([row])
    const repo = new ImageRepository(sql as never)

    const result = await repo.findById('img-uuid')

    expect(result).toEqual(row)
  })

  it('returns null when not found', async () => {
    const sql = makeSql([])
    const repo = new ImageRepository(sql as never)

    const result = await repo.findById('missing')

    expect(result).toBeNull()
  })
})

describe('ImageRepository.updateStatus', () => {
  it('returns the updated row', async () => {
    const row = makeRow({ status: 'PENDING' })
    const sql = makeSql([row])
    const repo = new ImageRepository(sql as never)

    const result = await repo.updateStatus('img-uuid', 'PENDING')

    expect(result.status).toBe('PENDING')
  })

  it('throws when no row is returned (id not found)', async () => {
    const sql = makeSql([])
    const repo = new ImageRepository(sql as never)

    await expect(repo.updateStatus('missing', 'PENDING')).rejects.toThrow()
  })
})

describe('ImageRepository.updateStatusTx', () => {
  it('calls the transaction sql and returns the updated row', async () => {
    const row = makeRow({ status: 'PENDING' })
    const tx = vi.fn().mockResolvedValue([row])
    const sql = makeSql()
    const repo = new ImageRepository(sql as never)

    const result = await repo.updateStatusTx(tx as never, 'img-uuid', 'PENDING')

    expect(tx).toHaveBeenCalledOnce()
    expect(result.status).toBe('PENDING')
  })
})

describe('ImageRepository.findStaleUploading', () => {
  it('returns rows from the query', async () => {
    const rows = [makeRow(), makeRow({ id: 'b' })]
    const sql = makeSql(rows)
    const repo = new ImageRepository(sql as never)

    const result = await repo.findStaleUploading(30)

    expect(result).toHaveLength(2)
  })
})

describe('ImageRepository.findStaleProcessing', () => {
  it('returns rows from the query', async () => {
    const rows = [makeRow({ status: 'PROCESSING' })]
    const sql = makeSql(rows)
    const repo = new ImageRepository(sql as never)

    const result = await repo.findStaleProcessing(15)

    expect(result).toHaveLength(1)
  })
})
