# TASK-ZJQT — ekran i18n ve tema envanteri

Durum: **altyapı bekleniyor**. Bu belge yalnızca envanter ve taşıma planıdır; ekranlarda
string veya tema dönüşümü yapılmamıştır.

## Kapsam ve sayım

- Web: `apps/web/src/app/**/page.tsx` altında 47 sayfa.
- Mobil: `apps/mobile/app/**/*.tsx` altında route layout ve route yardımcıları dahil 55 dosya.
- Ek web istemci ekranı: salon profilinin asıl UI'ını taşıyan
  `BusinessProfileClient.tsx`, ilgili salon sayfasıyla aynı partide ele alınmalı.
- Tarama, JSX metinleri ile string literal'ları aday olarak sayar. API yolları, class
  adları, enum değerleri ve geliştirici metinleri son taşıma sırasında ayıklanmalıdır.

| Alan | Dosya | Metin adayı | Hardcoded renk adayı |
|---|---:|---:|---:|
| Web auth | 8 | 143 | 0 |
| Web hesap | 5 | 55 | 0 |
| Web işletme paneli | 18 | 608 | 14 |
| Web public | 17 | 405 | 1 |
| Web legal | 9 | 243 | 0 |
| Web shell | 3 | 19 | 13 |
| Mobil auth | 8 | 158 | 18 |
| Mobil tabs | 7 | 166 | 40 |
| Mobil işletme paneli | 21 | 794 | 269 |
| Mobil randevu | 2 | 79 | 8 |
| Mobil işletme/rezervasyon | 3 | 100 | 27 |
| Mobil abonelik | 3 | 10 | 5 |
| Mobil profil ve shell | 11 | 117 | 14 |

Renk sayıları yalnızca `#hex`, `rgb(a)` ve `hsl(a)` eşleşmeleridir. Tailwind renk
class'ları ve tema dışı semantik renk adları ayrıca gözden geçirilmelidir.

## Yoğunluk öncelikleri

### Web

Çok yüksek yoğunluk:

- `app/(public)/for-business/page.tsx`
- `app/(business)/business-panel/subscription/page.tsx`
- `app/(business)/business-panel/appointments/page.tsx`
- `app/(auth)/register-business/page.tsx`
- `app/(business)/business-panel/calendar/page.tsx`
- `app/(business)/business-panel/reports/page.tsx`
- `app/(business)/business-panel/checkout/page.tsx`
- `app/(public)/page.tsx`
- `app/(public)/book/[slug]/page.tsx`
- `app/(public)/salon/[slug]/BusinessProfileClient.tsx`

Orta yoğunluk:

- Auth: login, register, forgot/reset/change password, verify email
- Account: appointments, profile, favorites, notifications
- Business: services, gallery, campaigns, staff, time-off, settings
- Public: search, categories, cities, category/city/district landing pages

Özel değerlendirme:

- Legal sayfalar uzun metinlidir. UI anahtarlarından ayrı `legal.*` namespace veya
  belge bazlı kaynak dosyaları kullanılmalıdır.
- Server component metadata metinleri, istemci hook'u kullanmadan altyapının server
  çeviri desenine göre taşınmalıdır.

### Mobil

Çok yüksek metin veya renk yoğunluğu:

- `app/business-panel/abonelik.tsx`
- `app/business-panel/profile.tsx`
- `app/business-panel/ayarlar.tsx`
- `app/business-panel/checkout.tsx`
- `app/business-panel/appointments.tsx`
- `app/business-panel/staff.tsx`
- `app/business-panel/time-off.tsx`
- `app/(tabs)/appointments.tsx`
- `app/(tabs)/profile.tsx`
- `app/(tabs)/index.tsx`
- `app/(tabs)/search.tsx`
- `app/appointment/[id].tsx`
- `app/business/[id]/book.tsx`
- `app/business/[slug].tsx`
- `app/(auth)/register-business.tsx`

Tema dönüşümünde en fazla dikkat isteyenler `abonelik`, `profile`, `checkout`,
`staff`, ana tab ekranları ve işletme profilidir. Bunlarda çok sayıda doğrudan hex
renk vardır.

## Namespace önerisi

Altyapı dokümanı ve referans ekran geldikten sonra kesinleştirilecektir.

| Namespace | İçerik |
|---|---|
| `common` | Ortak eylemler, navigasyon, yükleme/boş durum, ortak alan etiketleri |
| `validation` | Ortak form doğrulamaları ve API hata fallback'leri |
| `auth` | Giriş, kayıt, doğrulama, şifre ve hesap güvenliği |
| `appointment` | Randevu listesi/detayı, takvim, rezervasyon ve durum metinleri |
| `business` | İşletme bilgileri, panel ana sayfa, ayarlar ve onboarding |
| `service` | Hizmetler ve hizmet kategorileri |
| `staff` | Personel, çalışma saatleri ve izin |
| `customer` | Müşteri listesi/profili ve müşteri notları |
| `checkout` | Ödeme alma ve ödeme durumları |
| `subscription` | Abonelik, planlar ve iptal akışı |
| `package` | Paket ve seans metinleri; plural kuralları burada tutulur |
| `campaign` | Kampanya oluşturma, indirim türleri ve durumlar |
| `profile` | Son kullanıcı profili, favoriler, yorumlar ve bildirim tercihleri |
| `discovery` | Arama, kategori/şehir sayfaları, harita ve salon profili |
| `marketing` | Ana sayfa, işletmeler için, uygulama, yakında ve hakkımızda |
| `legal` | Yasal sayfa başlıkları, navigasyonu ve belge içerikleri |

Namespace içinde özellik bazlı alt ağaç kullanılmalı; platform adı anahtara
eklenmemelidir. Aynı anlam ve bağlamdaki web/mobil metinleri aynı anahtarı paylaşır.

## `common` altında merkezileştirilecek tekrarlar

```text
common.actions.save              Kaydet / Save
common.actions.saving            Kaydediliyor... / Saving...
common.actions.cancel            İptal / Cancel
common.actions.close             Kapat / Close
common.actions.delete            Sil / Delete
common.actions.edit              Düzenle / Edit
common.actions.update            Güncelle / Update
common.actions.continue          Devam Et / Continue
common.actions.back              Geri / Back
common.actions.retry             Tekrar Dene / Try Again
common.actions.search            Ara / Search
common.actions.select            Seç / Select
common.actions.confirm           Onayla / Confirm
common.filters.all               Tümü / All
common.date.today                Bugün / Today
common.date.tomorrow             Yarın / Tomorrow
common.state.loading             Yükleniyor... / Loading...
common.state.empty               Henüz ... yok / No ... yet
common.feedback.success          İşlem başarılı / Done
common.feedback.failure          İşlem başarısız / Something went wrong
common.fields.firstName          Ad / First name
common.fields.lastName           Soyad / Last name
common.fields.email              E-posta / Email
common.fields.phone              Telefon / Phone
common.fields.password           Şifre / Password
common.fields.website            Website / Website
common.entities.business         İşletme / Business
common.entities.appointment      Randevu / Appointment
common.entities.service          Hizmet / Service
common.entities.staff            Personel / Staff
common.entities.customer         Müşteri / Customer
```

Tam cümle boş durumlar `common.state.empty` üzerinden parçalı kurulmayacak; anlamı
değişen her bağlam kendi namespace'inde tam cümle anahtarı kullanacaktır.

## Ortak durum sözlükleri

- Randevu: pending, confirmed, completed, cancelled, cancelled by customer,
  cancelled by business, no-show.
- Ödeme: pending, successful, failed, refunded.
- Kampanya: active, scheduled, ended, draft.
- Genel: active, inactive, open, closed, approved, waiting.

Enum değeri ekranda doğrudan gösterilmeyecek. Durum anahtarları özellik namespace'i
altında tutulacak; renk eşlemesi ayrı semantik tema token'ından gelecektir.

## Dinamik ve locale-duyarlı metin kontrol listesi

- Paket/seans sayıları i18next plural anahtarlarıyla: `remaining_one`,
  `remaining_other` veya altyapının belgelenen plural deseni.
- Randevu, kampanya, izin ve abonelik tarihleri altyapının locale formatter'ıyla.
- TRY ve diğer tutarlar ortak para formatter'ıyla.
- Süreler (`{{count}} dakika`), kalan gün/seans ve sonuç sayıları interpolasyon ve
  plural ile; string birleştirme yapılmadan.
- Telefon, URL, API enum ve veritabanına yazılan değerler çevrilmeden.

## Önerilen parti sırası

Her parti ayrı commit ve web + mobile `npx tsc --noEmit` doğrulaması alır.

1. **Ortak sözlük + mobil auth** — altyapı desenini küçük ve izole ekranlarda doğrula.
2. **Web auth + hesap ekranları** — form/validation tekrarlarını ortaklaştır.
3. **Mobil profil ve ana tab shell** — navigasyon ve ortak boş durumlar.
4. **Web public discovery** — arama, kategori/şehir, salon profili ve rezervasyon.
5. **Randevu akışı (web + mobil)** — listeler, detay ve takvim; davranışa dokunma.
6. **İşletme paneli çekirdek** — dashboard, ayarlar, profil, galeri, onboarding.
7. **Hizmet + personel + izin** — paket işlerinden bağımsız sınırda tut.
8. **Checkout + abonelik + kampanyalar + raporlar**.
9. **Marketing sayfaları**.
10. **Legal sayfalar ve son ortak-string temizliği**.

Paket sistemiyle çakışmayı azaltmak için `package` ekran/metinleri Nova'nın ekranları
oturduktan sonra ayrı bir parti olmalıdır. `appointment/[id]`, web appointments ve
müşteri profili dosyalarında yalnızca mekanik string/token değişimi yapılmalı; yapı
taşınmamalıdır.

## Başlama kapısı

Toplu taşıma ancak aşağıdakilerin tümü sağlandığında başlar:

1. Ali'nin TASK-T2OD değişiklikleri `main` üzerinde commit'li.
2. `docs/theming-and-i18n.md` mevcut ve tamamen okunmuş.
3. Belgede gösterilen web ve mobil referans ekranları belirlenmiş ve incelenmiş.
4. Namespace yükleme, server component, plural, formatlama ve tema token desenleri
   netleşmiş.
5. İlk parti sırası ürün sahibiyle onaylanmış.
