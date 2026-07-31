import { describe, expect, it } from 'vitest';
import {
  appointmentDurationMinutes,
  appointmentServiceNames,
  appointmentServices,
} from './appointment-display';

describe('appointment display helpers', () => {
  const appointment = {
    startTime: '2026-07-31T10:00:00.000Z',
    endTime: '2026-07-31T11:20:00.000Z',
    service: { name: 'Saç Kesimi', durationMinutes: 60 },
    services: [
      { name: 'Saç Kesimi', durationMinutes: 60 },
      { name: 'Sakal', durationMinutes: 20 },
    ],
    totalDurationMinutes: 80,
  };

  it('shows all service names instead of only the primary service', () => {
    expect(appointmentServiceNames(appointment, ' + ')).toBe('Saç Kesimi + Sakal');
    expect(appointmentServices(appointment)).toHaveLength(2);
  });

  it('shows the complete duration', () => {
    expect(appointmentDurationMinutes(appointment)).toBe(80);
  });
});
