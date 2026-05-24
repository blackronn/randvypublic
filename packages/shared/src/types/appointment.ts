export type AppointmentStatus =
  | 'pending'
  | 'confirmed'
  | 'cancelled'
  | 'completed'
  | 'no_show';

export interface Appointment {
  id: string;
  businessId: string;
  customerId: string;
  staffId: string;
  serviceId: string;
  status: AppointmentStatus;
  startTime: Date;
  endTime: Date;
  notes: string | null;
  cancellationReason: string | null;
  createdAt: Date;
  updatedAt: Date;
}
