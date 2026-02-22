import { describe, it, expect } from 'vitest'
import { MockModerationAdapter } from '../mockModerationAdapter.js'

describe('MockModerationAdapter', () => {
  it('returns APPROVED for any object key', async () => {
    const adapter = new MockModerationAdapter()
    const result = await adapter.moderate('quarantine/any-key')
    expect(result.decision).toBe('APPROVED')
  })

  it('satisfies the IModerationPort interface shape', async () => {
    const adapter = new MockModerationAdapter()
    const result = await adapter.moderate('quarantine/test')
    expect(result).toHaveProperty('decision')
    expect(['APPROVED', 'DENIED']).toContain(result.decision)
  })
})
