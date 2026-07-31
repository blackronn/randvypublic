export type DisplayAppointmentService = {
  id?: string;
  name: string;
  durationMinutes: number;
  price?: number;
  maxPrice?: number | null;
  currency?: string;
  startTime?: string;
  endTime?: string;
};

export type DisplayableAppointment = {
  startTime?: string;
  endTime?: string;
  totalDurationMinutes?: number;
  service?: DisplayAppointmentService | null;
  services?: DisplayAppointmentService[] | null;
};

export function appointmentServices(appointment: DisplayableAppointment): DisplayAppointmentService[] {
  if (Array.isArray(appointment.services) && appointment.services.length > 0) {
    return appointment.services;
  }
  return appointment.service ? [appointment.service] : [];
}

export function appointmentServiceNames(appointment: DisplayableAppointment, separator = ', '): string {
  return appointmentServices(appointment).map((service) => service.name).join(separator) || 'Hizmet';
}

export function appointmentDurationMinutes(appointment: DisplayableAppointment): number {
  if (Number.isFinite(appointment.totalDurationMinutes) && Number(appointment.totalDurationMinutes) > 0) {
    return Number(appointment.totalDurationMinutes);
  }

  const services = appointmentServices(appointment);
  const serviceTotal = services.reduce((sum, service) => sum + (Number(service.durationMinutes) || 0), 0);
  if (serviceTotal > 0) return serviceTotal;

  if (appointment.startTime && appointment.endTime) {
    const duration = Math.round(
      (new Date(appointment.endTime).getTime() - new Date(appointment.startTime).getTime()) / 60_000,
    );
    if (duration > 0) return duration;
  }

  return 0;
}

export function appointmentServiceSummary(appointment: DisplayableAppointment): string {
  const services = appointmentServices(appointment);
  if (services.length === 0) return 'Hizmet';
  return services.map((service) => `${service.name} · ${service.durationMinutes} dk`).join('\n');
}
