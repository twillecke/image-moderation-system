export type ModerationDecision = 'APPROVED' | 'DENIED'

export interface ModerationResult {
  decision: ModerationDecision
  reason?: string
}

export interface IModerationPort {
  moderate(objectKey: string): Promise<ModerationResult>
}
