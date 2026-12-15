import { afterEach, describe, expect, it, vi } from 'vitest';
import { MAX_COOLDOWN_MS, parseRetryAfter, reportRateLimited, resetGatewayPacing } from './gatewayPacer';

afterEach(() => resetGatewayPacing());

describe('parseRetryAfter', () => {
  it('reads delta-seconds and HTTP dates', () => {
    expect(parseRetryAfter('120')).toBe(120_000);
    const now = Date.parse('2026-12-15T12:00:00Z');
    vi.useFakeTimers({ toFake: ['Date'], now });
    try {
      expect(parseRetryAfter('Tue, 15 Dec 2026 12:01:00 GMT')).toBe(60_000);
    } finally {
      vi.useRealTimers();
    }
  });

  it('rejects values that are not a finite, non-negative delay', () => {
    expect(parseRetryAfter('Infinity')).toBeUndefined();
    expect(parseRetryAfter('-Infinity')).toBeUndefined();
    expect(parseRetryAfter('-5')).toBeUndefined();
    expect(parseRetryAfter('soon')).toBeUndefined();
    expect(parseRetryAfter('1e400')).toBeUndefined();
    expect(parseRetryAfter(null)).toBeUndefined();
  });
});

describe('reportRateLimited', () => {
  it('honours a Retry-After beyond the 30 s backoff cap', () => {
    const pause = reportRateLimited('g', 5 * 60_000);
    expect(pause).toBeGreaterThanOrEqual(5 * 60_000);
  });

  it('clamps a huge Retry-After to the cooldown maximum', () => {
    expect(MAX_COOLDOWN_MS).toBe(15 * 60_000);
    expect(reportRateLimited('g', parseRetryAfter('99999999'))).toBeLessThanOrEqual(MAX_COOLDOWN_MS + 250);
    expect(reportRateLimited('h', Infinity)).toBeLessThanOrEqual(MAX_COOLDOWN_MS + 250);
    expect(reportRateLimited('i', NaN)).toBeLessThanOrEqual(30_000 + 250);
  });
});
