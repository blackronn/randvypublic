export type AppointmentStatus =
  | 'PENDING'
  | 'CONFIRMED'
  | 'COMPLETED'
  | 'CHECKED_OUT'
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
  // App'e kayitli olmayan, isletmenin kendi musteri listesinden secilen musteri.
  // Manuel randevuda customer bos ama bu dolu olabilir — musteri adi bundan gelir.
  manualCustomer?: {
    id: string;
    firstName: string;
    lastName: string | null;
    email?: string | null;
    phone?: string | null;
  } | null;
  service: { id: string; name: string; durationMinutes: number; price: number };
  services?: Array<{
    id: string;
    appointmentServiceId?: string;
    name: string;
    sortOrder?: number;
    durationMinutes: number;
    price: number;
    maxPrice?: number | null;
    currency?: string;
    startTime?: string;
    endTime?: string;
  }>;
  totalDurationMinutes?: number;
  totalMaxPrice?: number;
  staff: { id: string; firstName: string; lastName: string; avatarUrl?: string | null; color?: string | null };
}

export interface ServiceCategory {
  id: string;
  name: string;
  icon?: string | null;
  sortOrder: number;
  _count?: { services: number };
}

export interface PanelService {
  id: string;
  name: string;
  description?: string | null;
  durationMinutes: number;
  price: number;
  maxPrice?: number | null;
  currency: string;
  isActive: boolean;
  categoryId?: string | null;
  category?: { id: string; name: string; icon?: string | null } | null;
}

export interface BusinessImage {
  id: string;
  url: string;
  sortOrder: number;
}

export interface PanelCustomer {
  id: string;
  firstName: string;
  lastName: string;
  phone?: string | null;
  email: string;
  avatarUrl?: string | null;
  totalAppointments: number;
  totalSpent: number;
  lastAppointmentAt: string;
}

export interface ReportSummary {
  totalRevenue: number;
  totalAppointments: number;
  completedAppointments: number;
  cancelledAppointments: number;
  avgRevenuePerAppointment: number;
  newCustomers: number;
}

export interface ReportData {
  summary: ReportSummary;
  dailyRevenue: { date: string; revenue: number; count: number }[];
  byService: { serviceId: string; name: string; revenue: number; count: number; pct: number }[];
  byStaff: {
    staffId: string;
    name: string;
    revenue: number;
    count: number;
    color: string | null;
    uniqueCustomers?: number;
    repeatCustomers?: number;
    repeatRate?: number;
    avgTicket?: number;
    avgRating?: number | null;
    reviewCount?: number;
  }[];
  from: string;
  to: string;
}

export interface StaffWorkHour {
  dayOfWeek: number; // 0 = Pazar, 1 = Pazartesi, ..., 6 = Cumartesi
  openTime: string;  // "HH:mm"
  closeTime: string; // "HH:mm"
  isClosed: boolean;
}

export interface TimeOff {
  id: string;
  staffId?: string | null;
  startDate: string;
  endDate: string;
  reason?: string | null;
  type?: 'VACATION' | 'SICK' | 'PERSONAL' | 'OTHER' | string;
  staff?: {
    id: string;
    firstName: string;
    lastName: string;
    color?: string | null;
  } | null;
}

export interface PanelStaff {
  id: string;
  userId?: string | null;
  firstName: string;
  lastName: string;
  avatarUrl?: string | null;
  bio?: string | null;
  isActive: boolean;
  isAvailable?: boolean;
  isOwner?: boolean;
  color?: string | null;
  services: { id: string; name: string }[];
  workHours?: StaffWorkHour[];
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
