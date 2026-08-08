import { combineIstanbulDateTime, getIstanbulDateRange } from '../../utils/time.js';

export interface TimeOffRangeInput {
  startDate: string;
  endDate: string;
  isAllDay?: boolean;
  startTime?: string;
  endTime?: string;
}

export function timeOffAppointmentRange(input: TimeOffRangeInput): {
  start: Date;
  end: Date;
} {
  const { startDate, endDate, isAllDay = true, startTime, endTime } = input;

  if (!isAllDay && startTime && endTime) {
    return {
      start: combineIstanbulDateTime(startDate, startTime),
      end: combineIstanbulDateTime(endDate, endTime),
    };
  }

  return {
    start: getIstanbulDateRange(startDate).start,
    end: getIstanbulDateRange(endDate).end,
  };
}

export function timeOffCancellationReason(reason?: string | null): string {
  const suffix = reason?.trim() ? ` (${reason.trim()})` : '';
  return `İşletmenin izin veya tatil gününde olması${suffix}`;
}
