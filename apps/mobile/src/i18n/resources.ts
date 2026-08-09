export const resources = {
  tr: {
    common: {
      settings: 'Ayarlar', language: 'Dil', theme: 'Görünüm', system: 'Sistem', light: 'Açık', dark: 'Koyu',
      turkish: 'Türkçe', english: 'English', loading: 'Yükleniyor...', businessSettings: 'İŞLETME AYARLARI',
    },
    business: {
      autoConfirmTitle: 'Otomatik Onay (Bana Özel)', autoConfirmOn: 'Sana alınan randevular otomatik onaylanıyor',
      autoConfirmOff: 'Sana alınan randevuları manuel onaylıyorsun', servicesTitle: 'Hizmetler Kurulumu',
      servicesSubtitle: 'Hizmet ekle, düzenle ve kategorilere ayır', hoursTitle: 'Çalışma Saatleri',
      hoursSubtitle: 'Açılış saatlerini ve tatil günlerini ayarla', staffTitle: 'Personel Yönetimi',
      staffSubtitle: 'Personel ekle, düzenle ve izinleri yönet', profileTitle: 'İşletme Bilgileri & Galeri',
      profileSubtitle: 'İşletme adı, adres, iletişim ve fotoğrafları düzenle',
    },
    appointment: {}, package: {},
  },
  en: {
    common: {
      settings: 'Settings', language: 'Language', theme: 'Appearance', system: 'System', light: 'Light', dark: 'Dark',
      turkish: 'Türkçe', english: 'English', loading: 'Loading...', businessSettings: 'BUSINESS SETTINGS',
    },
    business: {
      autoConfirmTitle: 'Auto-confirm (Just for me)', autoConfirmOn: 'Appointments booked with you are confirmed automatically',
      autoConfirmOff: 'You confirm appointments booked with you manually', servicesTitle: 'Service Setup',
      servicesSubtitle: 'Add, edit, and categorize services', hoursTitle: 'Working Hours',
      hoursSubtitle: 'Set opening hours and days off', staffTitle: 'Staff Management',
      staffSubtitle: 'Add staff and manage their permissions', profileTitle: 'Business Details & Gallery',
      profileSubtitle: 'Edit business name, address, contact details, and photos',
    },
    appointment: {}, package: {},
  },
} as const;
