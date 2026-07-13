import { describe, expect, it, vi } from 'vitest';
import { createSelfServeTrialEndDate, SELF_SERVE_TRIAL_DAYS } from './businesses.service.js';

describe('self-serve business trial', () => {
  it('uses a 45-day trial period for website business signups', () => {
    expect(SELF_SERVE_TRIAL_DAYS).toBe(45);

    const now = new Date('2026-07-13T10:00:00.000Z');
    const trialEnd = createSelfServeTrialEndDate(now);

    const diffMs = trialEnd.getTime() - now.getTime();
    expect(diffMs).toBe(45 * 24 * 60 * 60 * 1000);
  });
});
