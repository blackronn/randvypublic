'use client';
import Link from 'next/link';
import { Check, Calendar, Users, BarChart3, CreditCard, Smartphone, Sparkles } from '@/components/icons';
import { Button } from '@/components/ui/Button';

export default function ForBusinessPage() {
  return (
    <>
      <section className="bg-gradient-to-br from-primary via-primary-600 to-primary-800 text-white">
        <div className="max-w-container mx-auto px-4 sm:px-6 py-20 sm:py-28 text-center">
          <span className="inline-block px-3 py-1 mb-5 text-xs font-semibold bg-white/15 rounded-full border border-white/20">
            İşletmen için
          </span>
          <h1 className="text-4xl sm:text-6xl font-bold leading-tight mb-6">
            Randevularını dijitalleştir,<br />
            <span className="text-primary-100">işini büyüt.</span>
          </h1>
          <p className="text-lg text-white/85 mb-10 max-w-2xl mx-auto">
            Online randevu sistemi, müşteri yönetimi, raporlar ve ödemeler — tek panelde.
          </p>
          <div className="flex flex-wrap gap-3 justify-center">
            <Link href="/register?role=business">
              <Button size="lg" className="bg-white text-primary hover:bg-primary-100">
                30 Gün Ücretsiz Dene
              </Button>
            </Link>
            <Link href="#pricing">
              <Button size="lg" variant="outline" className="text-white border-white hover:bg-white/10">
                Planları İncele
              </Button>
            </Link>
          </div>
        </div>
      </section>

      <section className="max-w-container mx-auto px-4 sm:px-6 py-20">
        <h2 className="text-3xl font-bold text-center mb-12">Tüm özellikler dahil</h2>
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {FEATURES.map((f) => (
            <div key={f.title} className="bg-white rounded-xl border border-border-soft p-6">
              <div className="w-11 h-11 rounded-lg bg-primary-100 text-primary grid place-items-center mb-3">
                <f.icon size={20} />
              </div>
              <h3 className="font-semibold mb-1.5">{f.title}</h3>
              <p className="text-sm text-ink-dim">{f.desc}</p>
            </div>
          ))}
        </div>
      </section>

      <section id="pricing" className="bg-white border-y border-border-soft py-20">
        <div className="max-w-container mx-auto px-4 sm:px-6">
          <h2 className="text-3xl font-bold text-center mb-2">Basit fiyatlandırma</h2>
          <p className="text-center text-ink-dim mb-12">İhtiyacına göre seç. İstediğin zaman iptal et.</p>
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-5 max-w-5xl mx-auto">
            {PLANS.map((p) => (
              <div key={p.label} className={`rounded-2xl p-6 ${p.featured ? 'bg-primary text-white' : 'bg-white border border-border-soft'}`}>
                <h3 className="font-semibold mb-2">{p.label}</h3>
                <p className="text-3xl font-bold">₺{p.price}</p>
                <p className={`text-xs mb-4 ${p.featured ? 'text-white/80' : 'text-ink-dim'}`}>/ {p.period}</p>
                <ul className="space-y-2 text-sm mb-6">
                  {['Sınırsız randevu', 'Tüm raporlar', 'Personel yönetimi', 'Online ödeme'].map((f) => (
                    <li key={f} className="flex gap-2"><Check size={14} className={p.featured ? 'text-primary-100' : 'text-success'} /> {f}</li>
                  ))}
                </ul>
                <Link href="/register?role=business">
                  <Button fullWidth variant={p.featured ? 'secondary' : 'outline'}>Başla</Button>
                </Link>
              </div>
            ))}
          </div>
        </div>
      </section>
    </>
  );
}

const FEATURES = [
  { icon: Calendar, title: 'Online Randevu Sistemi', desc: 'Müşterilerin 7/24 randevu alabilsin. Çakışma yok, kayıp yok.' },
  { icon: Users, title: 'Müşteri Yönetimi', desc: 'Müşteri geçmişi, notlar ve sadakat takibi tek panelde.' },
  { icon: BarChart3, title: 'Detaylı Raporlar', desc: 'Gelir, popüler hizmetler, doluluk oranı — anlık veri.' },
  { icon: CreditCard, title: 'Online Ödeme', desc: 'Kart, kapora veya yerinde — esnek ödeme seçenekleri.' },
  { icon: Smartphone, title: 'Mobil Uygulama', desc: 'Hem iOS hem Android — her yerden yönet.' },
  { icon: Sparkles, title: 'Otomatik Hatırlatmalar', desc: 'SMS ve push bildirim ile no-show oranını düşür.' },
];

const PLANS = [
  { label: 'Aylık', price: '499', period: 'ay', featured: false },
  { label: '3 Aylık', price: '1.299', period: '3 ay', featured: false },
  { label: '6 Aylık', price: '2.399', period: '6 ay', featured: true },
  { label: 'Yıllık', price: '3.999', period: 'yıl', featured: false },
];
