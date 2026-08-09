import { AppointmentPackageUsageStatus, CustomerPackageStatus } from '@prisma/client';

export interface PackageBalance {
  totalSessions: number;
  reservedSessions: number;
  usedSessions: number;
}

export function availableSessions(balance: PackageBalance): number {
  return balance.totalSessions - balance.reservedSessions - balance.usedSessions;
}

export function assertBalanceInvariant(balance: PackageBalance): void {
  if (
    balance.totalSessions <= 0
    || balance.reservedSessions < 0
    || balance.usedSessions < 0
    || availableSessions(balance) < 0
  ) {
    throw new Error('INVALID_PACKAGE_BALANCE');
  }
}

export function automaticPackageStatus(input: {
  currentStatus: CustomerPackageStatus;
  endsAt: Date;
  balances: PackageBalance[];
  now?: Date;
}): CustomerPackageStatus {
  if (
    input.currentStatus === CustomerPackageStatus.CANCELLED
    || input.currentStatus === CustomerPackageStatus.REFUNDED
    || input.currentStatus === CustomerPackageStatus.FROZEN
  ) return input.currentStatus;
  if (input.endsAt <= (input.now ?? new Date())) return CustomerPackageStatus.EXPIRED;
  return input.balances.every((balance) => availableSessions(balance) === 0)
    ? CustomerPackageStatus.EXHAUSTED
    : CustomerPackageStatus.ACTIVE;
}

export function ledgerStep(previousBalance: number, delta: number) {
  const nextBalance = previousBalance + delta;
  if (nextBalance < 0) throw new Error('INSUFFICIENT_PACKAGE_BALANCE');
  return { previousBalance, nextBalance, delta };
}

export function canSettleReservation(status: AppointmentPackageUsageStatus): boolean {
  return status === AppointmentPackageUsageStatus.RESERVED;
}
