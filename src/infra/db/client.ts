import postgres from 'postgres'

export type Sql = ReturnType<typeof postgres>

export function createSql(): Sql {
  const DATABASE_URL = process.env['DATABASE_URL']
  if (!DATABASE_URL) throw new Error('DATABASE_URL env var is required')
  return postgres(DATABASE_URL, {
    max: 10,
    idle_timeout: 30,
    connect_timeout: 10,
  })
}
