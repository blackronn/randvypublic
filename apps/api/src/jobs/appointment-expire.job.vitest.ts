import { describe, expect, it } from 'vitest';
import { AUTO_COMPLETE_DELAY_MS, automaticCompletionCutoff } from './appointment-expire.job.js';

describe('appointment automatic completion', () => {
  it('uses a cutoff two hours before now', () => {
    const now = new Date('2026-07-29T15:30:00.000Z');
    expect(AUTO_COMPLETE_DELAY_MS).toBe(2 * 60 * 60 * 1000);
    expect(automaticCompletionCutoff(now).toISOString()).toBe('2026-07-29T13:30:00.000Z');
  });
});
