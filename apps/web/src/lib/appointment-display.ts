export type AppointmentDisplayService = {
  id?: string;
  name: string;
  durationMinutes?: number;
  price?: number;
};

export type AppointmentDisplaySource = {
  startTime?: string;
  endTime?: string;
  totalDurationMinutes?: number;
  service?: AppointmentDisplayService | null;
  services?: AppointmentDisplayService[] | null;
};

export function appointmentServices(appointment: AppointmentDisplaySource): AppointmentDisplayService[] {
  if (Array.isArray(appointment.services) && appointment.services.length > 0) return appointment.services;
  return appointment.service ? [appointment.service] : [];
}

export function appointmentServiceNames(appointment: AppointmentDisplaySource, separator = ', '): string {
  return appointmentServices(appointment).map((service) => service.name).join(separator) || 'Hizmet';
}

export function appointmentDurationMinutes(appointment: AppointmentDisplaySource): number {
  if (Number.isFinite(appointment.totalDurationMinutes) && Number(appointment.totalDurationMinutes) > 0) {
    return Number(appointment.totalDurationMinutes);
  }
  const servicesTotal = appointmentServices(appointment)
    .reduce((sum, service) => sum + (Number(service.durationMinutes) || 0), 0);
  if (servicesTotal > 0) return servicesTotal;
  if (appointment.startTime && appointment.endTime) {
    const duration = Math.round(
      (new Date(appointment.endTime).getTime() - new Date(appointment.startTime).getTime()) / 60_000,
    );
    if (duration > 0) return duration;
  }
  return 0;
}
