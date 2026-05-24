export type AppointmentStatus =
  | 'PENDING'
  | 'CONFIRMED'
  | 'COMPLETED'
  | 'NO_SHOW'
  | 'CANCELLED_BY_CUSTOMER'
  | 'CANCELLED_BY_BUSINESS';

export interface PanelAppointment {
  id: string;
  startTime: string;
  endTime: string;
  status: AppointmentStatus;
  totalPrice: number;
  currency: string;
  notes?: string | null;
  customer: {
    id: string;
    firstName: string;
    lastName: string;
    email: string;
    phone?: string | null;
    avatarUrl?: string | null;
  };
  service: { id: string; name: string; durationMinutes: number; price: number };
  staff: { id: string; firstName: string; lastName: string; avatarUrl?: string | null };
}

export interface PanelService {
  id: string;
  name: string;
  description?: string | null;
  durationMinutes: number;
  price: number;
  currency: string;
  isActive: boolean;
}

export interface PanelStaff {
  id: string;
  firstName: string;
  lastName: string;
  avatarUrl?: string | null;
  bio?: string | null;
  isActive: boolean;
  services: { id: string; name: string }[];
}

export interface DashboardStats {
  todayAppointments: number;
  pendingCount: number;
  weekRevenue: number;
  monthRevenue: number;
  monthRevenueTrendPercent: number;
  avgRating: number;
  reviewCount: number;
}
