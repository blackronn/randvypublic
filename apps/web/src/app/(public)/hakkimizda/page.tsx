import type { Metadata } from 'next';
import Link from 'next/link';
import { BadgeCheck, Smartphone, Users } from '@/components/icons';
import { PaymentTrustBar } from '@/components/legal/PaymentTrustBar';
import { LEGAL } from '@/lib/legal-info';

export const metadata: Metadata = {
  title: `Hakkımızda | ${LEGAL.brandName}`,
  description: `${LEGAL.brandName} hakkında kurumsal bilgiler, güvenli ödeme ve müşteri/işletme deneyimi yaklaşımı.`,
};

export default function AboutPage() {
  return (
    <div className="bg-surface-low">
      <div className="max-w-container mx-auto px-4 sm:px-6 py-10 sm:py-14">
        <div className="max-w-4xl space-y-6">
          <div className="space-y-3">
            <p className="text-sm font-semibold text-primary">Hakkımızda</p>
            <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-ink">
              {LEGAL.brandName}, işletmeler ile müşterileri daha düzenli bir randevu deneyiminde buluşturur.
            </h1>
            <p className="max-w-3xl text-base sm:text-lg leading-relaxed text-ink-mid">
              Randvy; güzellik, bakım ve randevu odaklı işletmelerin takvim, hizmet, müşteri ve abonelik
              süreçlerini tek yerden yönetebilmesi için geliştirilen bir yazılım platformudur.
            </p>
          </div>

          <div className="grid gap-4 md:grid-cols-3">
            <InfoCard
              icon={<Users size={18} className="text-primary" />}
              title="Müşteri tarafı"
              text="Kullanıcılar işletmeleri inceleyebilir, hizmet seçebilir ve uygun saatlerde güvenle randevu oluşturabilir."
            />
            <InfoCard
              icon={<Smartphone size={18} className="text-primary" />}
              title="İşletme tarafı"
              text="İşletmeler; hizmet, personel, galeri, müşteri ve rapor akışlarını web ve mobil panelden yönetir."
            />
            <InfoCard
              icon={<BadgeCheck size={18} className="text-primary" />}
              title="Güven yaklaşımı"
              text="Yasal metinler, ödeme bilgilendirmesi ve hesap/veri güvenliği tek merkezden güncel tutulur."
            />
          </div>

          <div className="rounded-2xl border border-border-soft bg-white p-6 sm:p-8 space-y-4">
            <h2 className="text-xl font-semibold text-ink">Kurumsal bilgiler</h2>
            <div className="grid gap-3 sm:grid-cols-2 text-sm text-ink-mid">
              <p><strong className="text-ink">Ad/Unvan:</strong> {LEGAL.companyName} ({LEGAL.legalForm})</p>
              <p><strong className="text-ink">Marka:</strong> {LEGAL.brandName}</p>
              <p><strong className="text-ink">Vergi Dairesi:</strong> {LEGAL.taxOffice}</p>
              <p><strong className="text-ink">E-posta:</strong> {LEGAL.email}</p>
              <p><strong className="text-ink">Telefon:</strong> {LEGAL.phone}</p>
              <p><strong className="text-ink">Web sitesi:</strong> {LEGAL.siteUrl}</p>
            </div>
            <p className="text-sm leading-relaxed text-ink-mid">
              <strong className="text-ink">Adres:</strong> {LEGAL.address}
            </p>
          </div>

          <PaymentTrustBar />

          <div className="rounded-2xl border border-border-soft bg-white p-6 sm:p-8 space-y-4">
            <h2 className="text-xl font-semibold text-ink">Teslimat ve hizmet modeli</h2>
            <p className="text-sm leading-relaxed text-ink-mid">
              Randvy fiziksel ürün satışı yapmaz. İşletme abonelikleri ve platform hizmetleri dijital olarak
              sunulur; hesap onayı ve ödeme doğrulamasının ardından ilgili yetkiler çevrimiçi olarak aktive edilir.
            </p>
            <p className="text-sm leading-relaxed text-ink-mid">
              Abonelik, ödeme ve iade esaslarının tamamı için{' '}
              <Link href="/legal/distance-sales" className="font-medium text-primary underline underline-offset-2">
                İşletme Abonelik Sözleşmesi
              </Link>{' '}
              ve{' '}
              <Link href="/legal/delivery-returns" className="font-medium text-primary underline underline-offset-2">
                Teslimat ve İade Şartları
              </Link>{' '}
              sayfaları esas alınır.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

function InfoCard({
  icon,
  title,
  text,
}: {
  icon: React.ReactNode;
  title: string;
  text: string;
}) {
  return (
    <div className="rounded-2xl border border-border-soft bg-white p-5 space-y-3">
      <div className="flex h-10 w-10 items-center justify-center rounded-full bg-primary-50">
        {icon}
      </div>
      <div>
        <h2 className="text-base font-semibold text-ink">{title}</h2>
        <p className="mt-2 text-sm leading-relaxed text-ink-mid">{text}</p>
      </div>
    </div>
  );
}
