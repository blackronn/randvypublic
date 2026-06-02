# @appointly/web

Appointly'nin profesyonel müşteri tarafı web sitesi. Next.js 14 (App Router) + TypeScript + Tailwind.

## Kurulum

```bash
# Root'tan
pnpm install
cd apps/web
cp .env.example .env.local
# .env.local'da NEXT_PUBLIC_API_URL'i ayarla

pnpm dev
# http://localhost:3001
```

## Yapı

```
src/
  app/
    (public)/        # Header + Footer wrap
      page.tsx                # Landing
      search/                 # Liste + harita
      salon/[slug]/           # İşletme profil (SSR)
      book/[slug]/            # Randevu akışı
      for-business/           # İşletmelere yönelik landing
    (auth)/          # Login/register/forgot-password
    (account)/       # Müşteri hesabı (randevular, favoriler, profil)
    (business)/      # İşletme paneli (sidebar layout)
      business-panel/
        page.tsx               # Bugün
        calendar/              # Takvim
        customers/             # Müşteriler
        services/              # Hizmetler
        staff/                 # Personel
        settings/              # Çalışma saatleri
        profile/               # İşletme bilgileri
        gallery/               # Galeri
        appointments/          # Tüm randevular
        reports/               # Gelir raporu
        time-off/              # İzinler
        social-media/          # Sosyal medya
        checkout/              # Checkout & satışlar
        subscription/          # Abonelik
        onboarding/            # Yeni işletme oluşturma
  components/
    ui/             # Button, Input, Card, Modal, Avatar, Rating, Badge, Skeleton
    layout/         # Header, Footer
    business/       # BusinessCard, BusinessMap, ServiceAccordion, RatingDistribution, PanelHeader
    providers/      # QueryProvider, AuthProvider
  hooks/            # useBusinesses, useAppointments, useAuth, useOwnedBusiness
  stores/           # auth.store, booking.store (Zustand + persist)
  lib/              # api (axios), auth-storage, resolve-url, utils
  types/            # Domain typing
```

## Tasarım

Mobil uygulama ile aynı teal palette. Tailwind tokens `tailwind.config.ts` içinde.

## Auth

- Token'lar `localStorage` + httpOnly olmayan cookie'de saklanır (middleware için).
- `middleware.ts` `/account` ve `/business-panel` rotalarını korur.
- Refresh token rotasyonu `axios` interceptor ile.

## Harita

`react-leaflet` + OpenStreetMap. Client-only dynamic import.

## Üretim build

```bash
pnpm build
pnpm start
```
