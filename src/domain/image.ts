export type ImageStatus =
  | 'UPLOADING'
  | 'PENDING'
  | 'PROCESSING'
  | 'PROCESSED'
  | 'DENIED'
  | 'FAILED'

export interface ImageRow {
  id: string
  object_key: string
  status: ImageStatus
  content_type: string | null
  size_bytes: number | null
  created_at: Date
  updated_at: Date
  moderated_at: Date | null
  denial_reason: string | null
}

export const VALID_TRANSITIONS: Record<ImageStatus, ImageStatus[]> = {
  UPLOADING:  ['PENDING'],
  PENDING:    ['PROCESSING'],
  PROCESSING: ['PROCESSED', 'DENIED', 'FAILED'],
  PROCESSED:  [],
  DENIED:     [],
  FAILED:     ['PROCESSING'],
}

export function assertTransition(from: ImageStatus, to: ImageStatus): void {
  if (!VALID_TRANSITIONS[from].includes(to)) {
    throw new Error(`Invalid state transition: ${from} → ${to}`)
  }
}
