/**
 * ════════════════════════════════════════════════════════════════════════════
 *  YASAL BİLGİLER — TEK DOLDURMA NOKTASI
 * ════════════════════════════════════════════════════════════════════════════
 *
 *  ⚠️  Aşağıdaki köşeli parantezli [...] alanları KENDİ ŞİRKET BİLGİLERİNLE
 *      DOLDUR. Bu alanlar tüm yasal sayfalarda (Gizlilik, Çerez, Kullanım
 *      Koşulları, Mesafeli Satış) otomatik kullanılır.
 *
 *  ⚠️  Bu metinler genel KVKK + e-ticaret şablonlarıdır. Yürürlüğe almadan
 *      önce bir hukuk danışmanına/avukata onaylatman önerilir.
 *
 *  Hangi alanları doldurmalısın:
 *   - companyName : Şirket tam ünvanı (A.Ş./Ltd.) veya şahıs işletmesiyse Ad Soyad
 *   - address     : Yasal/ticari adres
 *   - email       : Genel iletişim e-postası
 *   - kvkkEmail   : KVKK başvurularının geleceği e-posta
 *   - phone       : İletişim telefonu
 *   - mersis      : MERSİS no (şirketse) — şahıssa "—" bırakabilirsin
 *   - taxOffice   : Vergi dairesi
 *   - taxNo       : Vergi no (şirket) veya T.C. Kimlik No (şahıs)
 *   - kep         : KEP adresi (varsa; yoksa "—")
 *   - verbis      : VERBİS kayıt no — kayıt zorunluluğun yoksa o cümleyi bırak
 * ════════════════════════════════════════════════════════════════════════════
 */

export const LEGAL = {
  brandName: 'Randvy',
  siteUrl: 'https://randvy.com',

  // ── DOLDUR ──────────────────────────────────────────────────────────────
  companyName: '[ŞİRKET TAM ÜNVANI]',
  address: '[ŞİRKET ADRESİ]',
  email: 'info@randvy.com',
  kvkkEmail: 'kvkk@randvy.com',
  phone: '[TELEFON NUMARASI]',
  mersis: '[MERSİS NO]',
  taxOffice: '[VERGİ DAİRESİ]',
  taxNo: '[VERGİ NO / T.C. KİMLİK NO]',
  kep: '[KEP ADRESİ]',
  verbis: 'VERBİS kaydı: [KAYIT NO veya "kayıt zorunluluğu bulunmamaktadır"]',
  // ─────────────────────────────────────────────────────────────────────────

  // Son güncelleme — metinleri değiştirdiğinde elle güncelle
  lastUpdated: '6 Haziran 2026',
} as const;

/** Yasal sayfa listesi — footer ve yasal sayfa menüsü ortak kullanır. */
export const LEGAL_PAGES = [
  { href: '/legal/privacy',        label: 'Gizlilik ve KVKK' },
  { href: '/legal/cookies',        label: 'Çerez Politikası' },
  { href: '/legal/terms',          label: 'Kullanım Koşulları' },
  { href: '/legal/distance-sales', label: 'Mesafeli Satış Sözleşmesi' },
] as const;
