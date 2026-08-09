export const resources = {
  tr: {
    common: {
      theme: 'Görünüm', language: 'Dil', light: 'Açık', dark: 'Koyu', system: 'Sistem',
      searchPlaceholder: 'Salon, hizmet veya şehir ara...', findBusiness: 'İşletme Bul', categories: 'Kategoriler',
      app: 'Uygulama', forBusiness: 'İşletmen mi var?',
    },
    business: {}, appointment: {}, package: {},
    about: {
      eyebrow: 'Hakkımızda', title: '{{brand}}, işletmeler ile müşterileri daha düzenli bir randevu deneyiminde buluşturur.',
      intro: 'Randvy; güzellik, bakım ve randevu odaklı işletmelerin takvim, hizmet, müşteri ve abonelik süreçlerini tek yerden yönetebilmesi için geliştirilen bir yazılım platformudur.',
      customerTitle: 'Müşteri tarafı', customerText: 'Kullanıcılar işletmeleri inceleyebilir, hizmet seçebilir ve uygun saatlerde güvenle randevu oluşturabilir.',
      businessTitle: 'İşletme tarafı', businessText: 'İşletmeler; hizmet, personel, galeri, müşteri ve rapor akışlarını web ve mobil panelden yönetir.',
      trustTitle: 'Güven yaklaşımı', trustText: 'Yasal metinler, ödeme bilgilendirmesi ve hesap/veri güvenliği tek merkezden güncel tutulur.',
    },
  },
  en: {
    common: {
      theme: 'Appearance', language: 'Language', light: 'Light', dark: 'Dark', system: 'System',
      searchPlaceholder: 'Search salons, services, or cities...', findBusiness: 'Find a Business', categories: 'Categories',
      app: 'App', forBusiness: 'Own a business?',
    },
    business: {}, appointment: {}, package: {},
    about: {
      eyebrow: 'About us', title: '{{brand}} brings businesses and customers together for a smoother appointment experience.',
      intro: 'Randvy is a software platform built to help beauty, care, and appointment-based businesses manage calendars, services, customers, and subscriptions in one place.',
      customerTitle: 'For customers', customerText: 'Customers can explore businesses, choose services, and confidently book an available time.',
      businessTitle: 'For businesses', businessText: 'Businesses manage services, staff, galleries, customers, and reporting from the web and mobile dashboards.',
      trustTitle: 'Our trust approach', trustText: 'Legal documents, payment information, and account and data security are kept current in one place.',
    },
  },
} as const;
