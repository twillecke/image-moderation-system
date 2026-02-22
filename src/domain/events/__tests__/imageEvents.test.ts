import { describe, it, expect } from 'vitest'
import { IMAGE_READY_FOR_MODERATION } from '../imageEvents.js'

describe('IMAGE_READY_FOR_MODERATION', () => {
  it('is a non-empty string constant', () => {
    expect(typeof IMAGE_READY_FOR_MODERATION).toBe('string')
    expect(IMAGE_READY_FOR_MODERATION.length).toBeGreaterThan(0)
  })

  it('has the expected value', () => {
    expect(IMAGE_READY_FOR_MODERATION).toBe('IMAGE_READY_FOR_MODERATION')
  })
})
