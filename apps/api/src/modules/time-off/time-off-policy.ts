import { getIstanbulDateRange } from '../../utils/time.js';

export function timeOffAppointmentRange(startDate: string, endDate: string): {
  start: Date;
  end: Date;
} {
  return {
    start: getIstanbulDateRange(startDate).start,
    end: getIstanbulDateRange(endDate).end,
  };
}

export function timeOffCancellationReason(reason?: string | null): string {
  const suffix = reason?.trim() ? ` (${reason.trim()})` : '';
  return `İşletmenin izin veya tatil gününde olması${suffix}`;
}
