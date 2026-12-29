import { maskSecret } from './env.js';

export interface BffLogEvent {
  route: string;
  status: number;
  upstream?: string;
  latencyMs: number;
  isFallback?: boolean;
  errorCode?: string;
  note?: string;
}

export function logBffEvent(event: BffLogEvent, secretToRedact?: string | null): void {
  const safeEvent = {
    ...event,
    note: event.note ? maskSecret(event.note, secretToRedact) : undefined,
    timestamp: new Date().toISOString(),
  };

  if (event.status >= 500) {
    console.error(JSON.stringify(safeEvent));
  } else if (event.status >= 400 || event.isFallback) {
    console.warn(JSON.stringify(safeEvent));
  }
}
