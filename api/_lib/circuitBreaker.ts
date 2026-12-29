/**
 * Circuit Breaker SRE liviano por instancia para APIs estatales sin SLA formal (ADR-006).
 * Estados:
 *  - closed: permite peticiones normalmente.
 *  - open: bloquea peticiones durante `cooldownMs` tras `failureThreshold` fallos consecutivos.
 *  - half_open: al vencer el cooldown permite 1 sonda; si responde bien cierra, si falla reabre.
 */

export type CircuitState = 'closed' | 'open' | 'half_open';

export interface CircuitBreakerOptions {
  readonly failureThreshold?: number;
  readonly cooldownMs?: number;
}

export class CircuitBreaker {
  private readonly failureThreshold: number;
  private readonly cooldownMs: number;
  private consecutiveFailures = 0;
  private openedAtMs: number | null = null;
  private halfOpenProbeInFlight = false;

  constructor(options: CircuitBreakerOptions = {}) {
    this.failureThreshold = options.failureThreshold ?? 3;
    this.cooldownMs = options.cooldownMs ?? 5 * 60 * 1000;
  }

  getState(nowMs: number = Date.now()): CircuitState {
    if (this.openedAtMs === null) return 'closed';
    if (nowMs - this.openedAtMs >= this.cooldownMs) {
      return 'half_open';
    }
    return 'open';
  }

  canRequest(nowMs: number = Date.now()): boolean {
    const state = this.getState(nowMs);
    if (state === 'closed') return true;
    if (state === 'open') return false;
    if (this.halfOpenProbeInFlight) return false;
    this.halfOpenProbeInFlight = true;
    return true;
  }

  recordSuccess(): void {
    this.consecutiveFailures = 0;
    this.openedAtMs = null;
    this.halfOpenProbeInFlight = false;
  }

  recordFailure(nowMs: number = Date.now()): void {
    this.halfOpenProbeInFlight = false;
    if (this.openedAtMs !== null) {
      // Sonda half_open falló -> reabrir por otro cooldown completo
      this.openedAtMs = nowMs;
      return;
    }
    this.consecutiveFailures += 1;
    if (this.consecutiveFailures >= this.failureThreshold) {
      this.openedAtMs = nowMs;
    }
  }

  reset(): void {
    this.consecutiveFailures = 0;
    this.openedAtMs = null;
    this.halfOpenProbeInFlight = false;
  }
}
