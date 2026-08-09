import { AppointmentPackageUsageStatus, CustomerPackageStatus } from '@prisma/client';
import { describe, expect, it } from 'vitest';
import {
  assertBalanceInvariant,
  automaticPackageStatus,
  availableSessions,
  canSettleReservation,
  ledgerStep,
} from './package-policy.js';

describe('package balance policy', () => {
  it('never permits a concurrent-style second reservation below zero', () => {
    const lockedBalance = { totalSessions: 1, reservedSessions: 0, usedSessions: 0 };
    lockedBalance.reservedSessions += 1;
    expect(() => assertBalanceInvariant(lockedBalance)).not.toThrow();
    lockedBalance.reservedSessions += 1;
    expect(() => assertBalanceInvariant(lockedBalance)).toThrow('INVALID_PACKAGE_BALANCE');
  });

  it('releases a reservation without consuming a session', () => {
    const balance = { totalSessions: 2, reservedSessions: 1, usedSessions: 0 };
    const before = availableSessions(balance);
    balance.reservedSessions -= 1;
    expect(availableSessions(balance)).toBe(before + 1);
  });

  it('prevents consuming the same appointment service twice', () => {
    expect(canSettleReservation(AppointmentPackageUsageStatus.RESERVED)).toBe(true);
    expect(canSettleReservation(AppointmentPackageUsageStatus.CONSUMED)).toBe(false);
    expect(canSettleReservation(AppointmentPackageUsageStatus.RELEASED)).toBe(false);
  });

  it('moves to exhausted when all rights are used or reserved', () => {
    expect(automaticPackageStatus({
      currentStatus: CustomerPackageStatus.ACTIVE,
      endsAt: new Date('2027-01-01T00:00:00Z'),
      now: new Date('2026-08-09T00:00:00Z'),
      balances: [{ totalSessions: 2, reservedSessions: 1, usedSessions: 1 }],
    })).toBe(CustomerPackageStatus.EXHAUSTED);
  });

  it('moves active packages to expired at the end boundary', () => {
    expect(automaticPackageStatus({
      currentStatus: CustomerPackageStatus.ACTIVE,
      endsAt: new Date('2026-08-09T00:00:00Z'),
      now: new Date('2026-08-09T00:00:00Z'),
      balances: [{ totalSessions: 2, reservedSessions: 0, usedSessions: 0 }],
    })).toBe(CustomerPackageStatus.EXPIRED);
  });

  it('keeps a consistent previous/next ledger chain', () => {
    const sale = ledgerStep(0, 3);
    const reservation = ledgerStep(sale.nextBalance, -1);
    const consumption = ledgerStep(reservation.nextBalance, 0);
    const release = ledgerStep(consumption.nextBalance, 1);
    expect([sale, reservation, consumption, release]).toEqual([
      { previousBalance: 0, nextBalance: 3, delta: 3 },
      { previousBalance: 3, nextBalance: 2, delta: -1 },
      { previousBalance: 2, nextBalance: 2, delta: 0 },
      { previousBalance: 2, nextBalance: 3, delta: 1 },
    ]);
  });
});
