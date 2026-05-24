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
  isManual?: boolean;
  walkInName?: string | null;
  customer: {
    id: string;
    firstName: string;
    lastName: string;
    email: string;
    phone?: string | null;
    avatarUrl?: string | null;
  } | null;
  service: { id: string; name: string; durationMinutes: number; price: number };
  staff: { id: string; firstName: string; lastName: string; avatarUrl?: string | null; color?: string | null };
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
  isAvailable?: boolean;
  color?: string | null;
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
