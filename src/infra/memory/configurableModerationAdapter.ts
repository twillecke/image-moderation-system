import type { IModerationPort, ModerationDecision, ModerationResult } from '../../ports/IModerationPort.js'

export class ConfigurableModerationAdapter implements IModerationPort {
  private decision: ModerationDecision = 'APPROVED'

  setDecision(decision: ModerationDecision): void {
    this.decision = decision
  }

  async moderate(_objectKey: string): Promise<ModerationResult> {
    return { decision: this.decision }
  }
}
