import type { SubscriptionPlan } from '@prisma/client';
import { addCalendarMonths } from '../subscriptions/subscription-policy.js';

const PLAN_BY_MONTHS: Record<number, SubscriptionPlan> = {
  1: 'MONTHLY',
  3: 'QUARTERLY',
  6: 'BIANNUAL',
  12: 'ANNUAL',
};

export function subscriptionPlanForMonths(months: number): SubscriptionPlan {
  return PLAN_BY_MONTHS[months] ?? 'CUSTOM';
}

export function calculateGrantPeriod(
  existingEndDate: Date | null | undefined,
  months: number,
  now = new Date(),
) {
  const extensionBase = existingEndDate && existingEndDate > now ? existingEndDate : now;
  return {
    startDate: now,
    endDate: addCalendarMonths(extensionBase, months),
  };
}

export function calculateAdjustedEndDate(
  currentEndDate: Date,
  unit: 'DAYS' | 'MONTHS',
  value: number,
): Date {
  if (unit === 'MONTHS') return addCalendarMonths(currentEndDate, value);
  const result = new Date(currentEndDate);
  result.setUTCDate(result.getUTCDate() + value);
  return result;
}
