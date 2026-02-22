import type { IModerationPort, ModerationResult } from '../../ports/IModerationPort.js'

export class MockModerationAdapter implements IModerationPort {
  async moderate(_objectKey: string): Promise<ModerationResult> {
    return { decision: 'APPROVED' }
  }
}
