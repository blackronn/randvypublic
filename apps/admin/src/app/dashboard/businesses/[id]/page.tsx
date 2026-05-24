'use client';

import { useQuery } from '@tanstack/react-query';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { api, type ApiSuccess } from '@/lib/api';
import { Header } from '@/components/layout/Header';

export default function BusinessDetailPage() {
  const { id } = useParams<{ id: string }>();

  const { data: business, isLoading } = useQuery({
    queryKey: ['admin-business', id],
    queryFn: async () => {
      const { data: res } = await api.get<ApiSuccess<Record<string, unknown>>>(
        `/api/admin/businesses/${id}`,
      );
      return res.data;
    },
    enabled: !!id,
  });

  if (isLoading || !business) {
    return <p className="text-slate-500">Yükleniyor...</p>;
  }

  const b = business as {
    name: string;
    description?: string;
    phone: string;
    isVerified: boolean;
    isActive: boolean;
    owner: { firstName: string; lastName: string; email: string };
    category: { name: string };
    address?: { street: string; city: string };
    services: Array<{ name: string; durationMinutes: number; price: number }>;
    staff: Array<{ firstName: string; lastName: string }>;
    appointments: Array<{ startTime: string; status: string; customer: { firstName: string } }>;
    reviews: Array<{ rating: number; comment?: string }>;
  };

  return (
    <div>
      <Link href="/dashboard/businesses" className="text-sm text-primary hover:underline">
        ← İşletmelere dön
      </Link>
      <Header title={b.name} subtitle={b.category.name} />

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-xl border bg-white p-5">
          <h2 className="font-semibold">Profil</h2>
          <p className="mt-2 text-sm text-slate-600">{b.description ?? '—'}</p>
          <p className="mt-2 text-sm">{b.phone}</p>
          {b.address && (
            <p className="mt-1 text-sm text-slate-500">
              {b.address.street}, {b.address.city}
            </p>
          )}
          <p className="mt-2 text-sm">
            Sahip: {b.owner.firstName} {b.owner.lastName} ({b.owner.email})
          </p>
        </section>

        <section className="rounded-xl border bg-white p-5">
          <h2 className="font-semibold">Hizmetler ({b.services.length})</h2>
          <ul className="mt-2 space-y-1 text-sm">
            {b.services.slice(0, 8).map((s, i) => (
              <li key={i}>
                {s.name} — {s.durationMinutes} dk — ₺{s.price}
              </li>
            ))}
          </ul>
        </section>

        <section className="rounded-xl border bg-white p-5">
          <h2 className="font-semibold">Personel ({b.staff.length})</h2>
          <ul className="mt-2 space-y-1 text-sm">
            {b.staff.map((s, i) => (
              <li key={i}>
                {s.firstName} {s.lastName}
              </li>
            ))}
          </ul>
        </section>

        <section className="rounded-xl border bg-white p-5">
          <h2 className="font-semibold">Son Randevular</h2>
          <ul className="mt-2 space-y-1 text-sm">
            {b.appointments.map((a, i) => (
              <li key={i}>
                {a.customer.firstName} — {new Date(a.startTime).toLocaleString('tr-TR')} — {a.status}
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
