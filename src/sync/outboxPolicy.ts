export function nextAttemptAt(attempts: number, now: Date): Date {
  const baseMs = 500;
  const factor = 2;
  const capMs = 10 * 60 * 1000; // 10 min
  let delay = baseMs * Math.pow(factor, Math.max(0, attempts));
  if (delay > capMs) delay = capMs;
  const jitter = delay * (0.1 + Math.random() * 0.1); // 10-20%
  return new Date(now.getTime() + delay + jitter);
}

export function maxAttempts(): number {
  return 12;
}

export function shouldRetry(errorCode?: number): boolean {
  if (errorCode === undefined) return true;
  if (errorCode >= 500) return true;
  if (errorCode === 408 || errorCode === 425) return true;
  return false;
}
