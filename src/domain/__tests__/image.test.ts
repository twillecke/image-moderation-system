import { describe, it, expect } from 'vitest'
import { assertTransition, VALID_TRANSITIONS, type ImageStatus } from '../image.js'

const ALL_STATUSES: ImageStatus[] = [
  'UPLOADING',
  'PENDING',
  'PROCESSING',
  'PROCESSED',
  'DENIED',
  'FAILED',
]

describe('VALID_TRANSITIONS', () => {
  it('covers every ImageStatus', () => {
    for (const status of ALL_STATUSES) {
      expect(VALID_TRANSITIONS).toHaveProperty(status)
    }
  })
})

describe('assertTransition — valid paths', () => {
  const validCases: [ImageStatus, ImageStatus][] = [
    ['UPLOADING',  'PENDING'],
    ['PENDING',    'PROCESSING'],
    ['PROCESSING', 'PROCESSED'],
    ['PROCESSING', 'DENIED'],
    ['PROCESSING', 'FAILED'],
    ['FAILED',     'PROCESSING'],  // retry
  ]

  for (const [from, to] of validCases) {
    it(`${from} → ${to} does not throw`, () => {
      expect(() => assertTransition(from, to)).not.toThrow()
    })
  }
})

describe('assertTransition — invalid paths', () => {
  const invalidCases: [ImageStatus, ImageStatus][] = [
    ['UPLOADING',  'PROCESSED'],
    ['UPLOADING',  'PROCESSING'],
    ['UPLOADING',  'DENIED'],
    ['UPLOADING',  'FAILED'],
    ['PENDING',    'UPLOADING'],
    ['PENDING',    'PROCESSED'],
    ['PENDING',    'DENIED'],
    ['PROCESSED',  'PENDING'],
    ['PROCESSED',  'DENIED'],
    ['DENIED',     'PROCESSED'],
    ['DENIED',     'PENDING'],
    ['FAILED',     'PENDING'],
    ['FAILED',     'PROCESSED'],
  ]

  for (const [from, to] of invalidCases) {
    it(`${from} → ${to} throws`, () => {
      expect(() => assertTransition(from, to)).toThrow()
    })
  }
})
