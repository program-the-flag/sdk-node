const CAPACITY = 160;
const REPORT_INTERVAL_MS = 2_000;
const MAX_INPUT_AGE_MS = 10_000;

function milliseconds(value: number): number {
  return Math.min(65_535, Math.max(0, Math.round(value)));
}

export class ConnectionMetrics {
  private readonly pending = new Map<number, number>();
  private ackMs: number[] = [];
  private stateGapMs: number[] = [];
  private previousSnapshot?: number;
  private scoreBreak = false;
  private reportAt = performance.now() + REPORT_INTERVAL_MS;

  sent(sequence: number, now: number): void {
    this.pending.set(sequence, now);
    if (this.pending.size > 640) {
      const oldest = this.pending.keys().next().value;
      if (oldest !== undefined) this.pending.delete(oldest);
    }
  }

  ack(sequence: number, now: number, accepted: boolean): void {
    const sent = this.pending.get(sequence);
    this.pending.delete(sequence);
    if (accepted && sent !== undefined && now - sent <= MAX_INPUT_AGE_MS && this.ackMs.length < CAPACITY) {
      this.ackMs.push(milliseconds(now - sent));
    }
  }

  snapshot(running: boolean, now: number): void {
    if (!running || this.scoreBreak) {
      this.resetSnapshot();
      return;
    }
    if (this.previousSnapshot !== undefined && this.stateGapMs.length < CAPACITY) {
      this.stateGapMs.push(milliseconds(now - this.previousSnapshot));
    }
    this.previousSnapshot = now;
  }

  resetSnapshot(): void { this.previousSnapshot = undefined; }

  countdown(active: boolean): void {
    this.scoreBreak = active;
    this.resetSnapshot();
  }

  takeReport(now: number): { ackMs: number[]; stateGapMs: number[] } | undefined {
    if (now < this.reportAt) return;
    this.reportAt = now + REPORT_INTERVAL_MS;
    if (!this.ackMs.length && !this.stateGapMs.length) return;
    const report = { ackMs: this.ackMs, stateGapMs: this.stateGapMs };
    this.ackMs = [];
    this.stateGapMs = [];
    return report;
  }
}
