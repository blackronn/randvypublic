'use client';
import Link from 'next/link';
import { Search, MapPin, Calendar, Star, Sparkles, Scissors, Heart, Smile } from '@/components/icons';
import { Button } from '@/components/ui/Button';

export default function HomePage() {
  return (
    <>
      {/* Hero */}
      <section className="relative bg-gradient-to-br from-primary via-primary-600 to-primary-700 text-white overflow-hidden">
        <div className="absolute inset-0 opacity-10 [background-image:radial-gradient(circle_at_20%_20%,white_1px,transparent_1px)] [background-size:24px_24px]" />
        <div className="relative max-w-container mx-auto px-4 sm:px-6 py-20 sm:py-32">
          <div className="max-w-3xl">
            <span className="inline-block px-3 py-1 mb-5 text-xs font-semibold bg-white/15 backdrop-blur rounded-full border border-white/20">
              ✨ Türkiye'nin yeni nesil randevu platformu
            </span>
            <h1 className="text-4xl sm:text-6xl font-bold leading-tight mb-6">
              Saniyeler içinde<br />
              <span className="text-primary-100">randevu al.</span>
            </h1>
            <p className="text-lg sm:text-xl text-white/85 mb-10 max-w-2xl">
              Kuaför, güzellik salonu, masaj, sağlık ve daha fazlasında binlerce işletme arasından seçim yap. Anında onay, sıfır karmaşa.
            </p>

            {/* Search Bar */}
            <form
              action="/search"
              method="get"
              className="bg-white rounded-2xl p-2 flex flex-col sm:flex-row gap-2 shadow-lift max-w-2xl"
            >
              <div className="flex-1 flex items-center gap-2 px-4 h-12 text-ink">
                <Search size={18} className="text-ink-dim" />
                <input
                  name="search"
                  placeholder="Hizmet veya işletme ara"
                  className="flex-1 bg-transparent outline-none text-sm placeholder:text-ink-dim"
                />
              </div>
              <div className="flex-1 flex items-center gap-2 px-4 h-12 border-t sm:border-t-0 sm:border-l border-border-soft text-ink">
                <MapPin size={18} className="text-ink-dim" />
                <input
                  name="city"
                  placeholder="Şehir"
                  className="flex-1 bg-transparent outline-none text-sm placeholder:text-ink-dim"
                />
              </div>
              <Button type="submit" size="md" className="h-12 px-8">
                Ara
              </Button>
            </form>
          </div>
        </div>
      </section>

      {/* Categories */}
      <section className="max-w-container mx-auto px-4 sm:px-6 py-16">
        <h2 className="text-2xl sm:text-3xl font-bold mb-2">Kategoriye göre keşfet</h2>
        <p className="text-ink-dim mb-8">İhtiyacın olan her şey tek bir yerde.</p>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
          {[
            { icon: Scissors, label: 'Kuaför', slug: 'kuafor' },
            { icon: Sparkles, label: 'Güzellik', slug: 'guzellik' },
            { icon: Heart, label: 'Masaj', slug: 'masaj' },
            { icon: Smile, label: 'Diş', slug: 'dis' },
            { icon: Star, label: 'Tırnak', slug: 'tirnak' },
            { icon: Calendar, label: 'Spa', slug: 'spa' },
          ].map((cat) => (
            <Link
              key={cat.slug}
              href={`/search?category=${cat.slug}`}
              className="group flex flex-col items-center gap-3 p-6 rounded-xl border border-border-soft bg-white hover:border-primary hover:shadow-card transition-all"
            >
              <div className="w-14 h-14 rounded-full bg-primary-100 text-primary grid place-items-center group-hover:bg-primary group-hover:text-white transition-colors">
                <cat.icon size={24} />
              </div>
              <span className="font-medium text-sm">{cat.label}</span>
            </Link>
          ))}
        </div>
      </section>

      {/* How it works */}
      <section className="bg-white border-y border-border-soft py-16">
        <div className="max-w-container mx-auto px-4 sm:px-6">
          <h2 className="text-2xl sm:text-3xl font-bold text-center mb-12">Nasıl çalışır?</h2>
          <div className="grid sm:grid-cols-3 gap-8">
            {[
              { step: '1', title: 'Keşfet', desc: 'Yakınındaki en iyi işletmeleri filtrele.' },
              { step: '2', title: 'Seç', desc: 'Hizmet, personel ve uygun saati seç.' },
              { step: '3', title: 'Randevu Al', desc: 'Anında onay. Hatırlatma bildirimleri yanında.' },
            ].map((s) => (
              <div key={s.step} className="text-center">
                <div className="mx-auto w-12 h-12 rounded-full bg-primary text-white text-lg font-bold grid place-items-center mb-4">
                  {s.step}
                </div>
                <h3 className="font-semibold text-lg mb-2">{s.title}</h3>
                <p className="text-sm text-ink-dim">{s.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* For Business CTA */}
      <section className="max-w-container mx-auto px-4 sm:px-6 py-16">
        <div className="bg-gradient-to-br from-primary-100 to-secondary-container rounded-2xl p-8 sm:p-12 flex flex-col lg:flex-row items-start lg:items-center gap-8">
          <div className="flex-1">
            <h2 className="text-2xl sm:text-3xl font-bold mb-3">
              İşletmen mi var? <span className="text-primary">Büyüt.</span>
            </h2>
            <p className="text-ink-mid mb-6 max-w-xl">
              Online randevu, müşteri yönetimi, rapor, ödeme — tek panelde. İlk 30 gün ücretsiz dene.
            </p>
            <div className="flex flex-wrap gap-3">
              <Link href="/register?role=business">
                <Button size="lg">İşletme Kaydı Aç</Button>
              </Link>
              <Link href="/for-business">
                <Button size="lg" variant="outline">Detaylar</Button>
              </Link>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
