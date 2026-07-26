export const LEGAL = {
  brandName: 'Randvy',
  siteUrl: 'https://randvy.com',
  companyName: 'Burak Oğuzhan',
  legalForm: 'Şahıs işletmesi',
  address:
    'Bağlarbaşı Mah. Nergis Sk. Tuncerler Apt. No: 18 İç Kapı No: 7 Maltepe / İstanbul',
  email: 'destek@randvy.com',
  phone: '+90 532 399 99 97',
  taxOffice: 'Küçükyalı Vergi Dairesi',
  paymentProvider: 'iyzico Ödeme ve Elektronik Para Hizmetleri A.Ş.',
  lastUpdated: '13 Temmuz 2026',
  versions: {
    customerTerms: '2026-07-10',
    businessMembership: '2026-07-10',
    businessSubscription: '2026-07-10',
  },
} as const;

export const LEGAL_PAGES = [
  { href: '/legal/privacy', label: 'Gizlilik ve KVKK' },
  { href: '/legal/account-deletion', label: 'Hesap ve Veri Silme' },
  { href: '/legal/cookies', label: 'Çerez Politikası' },
  { href: '/legal/terms', label: 'Kullanım ve Üyelik Koşulları' },
  { href: '/legal/distance-sales', label: 'İşletme Abonelik Sözleşmesi' },
  { href: '/legal/delivery-returns', label: 'Teslimat ve İade Şartları' },
] as const;
