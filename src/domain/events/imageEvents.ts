export const IMAGE_READY_FOR_MODERATION = 'IMAGE_READY_FOR_MODERATION'

export interface ImageReadyForModerationPayload {
  imageId: string
  objectKey: string
}

export interface OutboxEventRow {
  id: string
  image_id: string
  event_type: string
  status: 'PENDING' | 'PROCESSING' | 'DONE' | 'FAILED'
  payload: Record<string, unknown>
  attempt_count: number
  created_at: Date
  locked_at: Date | null
  locked_by: string | null
}
