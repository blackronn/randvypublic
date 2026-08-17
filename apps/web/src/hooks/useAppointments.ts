import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api, unwrap } from '@/lib/api';
import type { Appointment } from '@/types';

export function useMyAppointments(filter?: 'upcoming' | 'past' | 'all') {
  return useQuery({
    queryKey: ['my-appointments', filter ?? 'all'],
    queryFn: () =>
      api
        .get<{ data: { items: Appointment[] } | Appointment[] }>('/api/appointments/my', {
          params: { filter },
        })
        .then((r) => {
          const d = unwrap(r) as any;
          return (Array.isArray(d) ? d : d?.items ?? []) as Appointment[];
        }),
  });
}

export function useCreateAppointment() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: {
      businessId: string;
      staffId: string;
      serviceId: string;
      serviceIds?: string[];
      startTime: string; // ISO
      notes?: string;
      // Kupon kodu randevuda METIN olarak saklanir; indirim adisyonda uygulanir.
      couponCode?: string;
    }) => api.post('/api/appointments', payload).then((r) => r.data?.data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['my-appointments'] });
    },
  });
}

export function useCancelAppointment() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, reason }: { id: string; reason?: string }) =>
      api.put(`/api/appointments/${id}/cancel`, { reason }).then((r) => r.data?.data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['my-appointments'] }),
  });
}
