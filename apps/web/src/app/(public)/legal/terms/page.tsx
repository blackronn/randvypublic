import type { Metadata } from 'next';
import Link from 'next/link';
import { LEGAL } from '@/lib/legal-info';

export const metadata: Metadata = {
  title: 'Kullanım Koşulları ve İşletme Üyelik Sözleşmesi',
  description: `${LEGAL.brandName} müşteri kullanımı ve işletme üyelik koşulları.`,
};

export default function TermsPage() {
  return (
    <>
      <h1>Kullanım Koşulları ve İşletme Üyelik Sözleşmesi</h1>
      <p>
        Bu koşullar, {LEGAL.companyName} tarafından {LEGAL.brandName} markasıyla sunulan web ve
        mobil randevu platformunun müşteriler, işletme sahipleri ve personel tarafından kullanımını
        düzenler. Sürüm: <strong>{LEGAL.versions.businessMembership}</strong>.
      </p>

      <h2>1. Platformun Rolü</h2>
      <p>
        Randvy, müşteriler ile bağımsız hizmet sağlayan işletmeleri buluşturan ve randevu yönetimi
        araçları sunan aracı teknoloji platformudur. Randevuya konu bakım, güzellik veya benzeri
        hizmetin sağlayıcısı ilgili işletmedir; hizmetin niteliği, ruhsatı, fiyatı ve ifasından işletme sorumludur.
      </p>

      <h2>2. Hesap ve Üyelik</h2>
      <ul>
        <li>Kullanıcı doğru, güncel ve kendisine ait bilgiler vermeli; hesabını başkasına kullandırmamalıdır.</li>
        <li>Parola ve cihaz güvenliğinden kullanıcı sorumludur; şüpheli erişim derhâl bildirilmelidir.</li>
        <li>İşletme sahibi, hesabına eklediği personelin yetkilerini ve platform kullanımını yönetir.</li>
        <li>18 yaşından küçük kullanıcılar işlemleri yasal temsilci gözetiminde yapmalıdır.</li>
      </ul>

      <h2>3. Müşteri Kuralları</h2>
      <ul>
        <li>Randevu bilgileri doğru girilmeli, gidilemeyecek randevu zamanında iptal edilmelidir.</li>
        <li>Yorum ve puanlar gerçek deneyime dayanmalı; hakaret, tehdit, yanıltıcı içerik ve kişisel veri içermemelidir.</li>
        <li>İşletmenin usulüne uygun bildirilen hizmet ve iptal kuralları dikkate alınmalıdır.</li>
      </ul>

      <h2>4. İşletme ve Personel Yükümlülükleri</h2>
      <ul>
        <li>Unvan, iletişim, konum, çalışma saati, personel, hizmet, süre ve KDV dâhil fiyat bilgileri güncel tutulur.</li>
        <li>Gerekli ruhsat, izin, mesleki yeterlilik, vergi ve tüketici yükümlülükleri işletmeye aittir.</li>
        <li>Platformdan erişilen müşteri verileri yalnızca randevu ve ilgili hizmet amacıyla, KVKK&apos;ya uygun işlenir.</li>
        <li>Müşteri listeleri, notlar ve iletişim bilgileri izinsiz pazarlama veya üçüncü kişilere aktarım için kullanılamaz.</li>
        <li>İşletme, kendi çalışan ve müşterilerine karşı veri sorumlusu olduğu faaliyetler bakımından gerekli aydınlatmayı yapar.</li>
      </ul>

      <h2>5. İçerik ve Fikri Haklar</h2>
      <p>
        Kullanıcı yüklediği görsel ve metinlerin haklarına sahip olduğunu kabul eder ve bunların
        platformda gösterilmesi için hizmet süresince sınırlı kullanım izni verir. Randvy yazılımı,
        tasarımı ve markası {LEGAL.companyName}&apos;a aittir; tersine mühendislik, yetkisiz kopyalama
        ve otomatik veri çekme yasaktır.
      </p>

      <h2>6. Yasak Kullanım ve Güvenlik</h2>
      <p>
        Sahte hesap, yetkisiz erişim, dolandırıcılık, zararlı yazılım, hizmet engelleme, başkasının
        verisini izinsiz kullanma ve mevzuata aykırı içerik yasaktır. Randvy güvenlik veya ihlal
        şüphesinde erişimi sınırlayabilir, içeriği kaldırabilir veya hesabı askıya alabilir.
      </p>

      <h2>7. Hizmet Sürekliliği ve Sorumluluk</h2>
      <p>
        Bakım, sağlayıcı kesintisi, mücbir sebep veya güvenlik gereği geçici kesinti olabilir.
        Emredici hukuk saklı kalmak üzere Randvy, bağımsız işletmenin sunduğu hizmetin sonucundan,
        işletme-müşteri uyuşmazlığından veya kullanıcının hatalı bilgisinden doğan zarardan sorumlu değildir.
      </p>

      <h2>8. Abonelik</h2>
      <p>
        İşletme panelinin ücretli özellikleri için seçilen plan ve ödeme türüne göre ayrıca{' '}
        <Link href="/legal/distance-sales">İşletme Abonelik ve Mesafeli Hizmet Sözleşmesi</Link>{' '}
        ödeme öncesinde kabul edilir. İşletme hesabı açmak tek başına ücretli abonelik başlatmaz.
      </p>

      <h2>9. Sona Erme ve Değişiklik</h2>
      <p>
        Kullanıcı hesabını kapatabilir; hukuki saklama yükümlülükleri devam eder. Esaslı sözleşme
        değişikliklerinde yeni sürüm kullanıcıya sunulur ve gerektiğinde yeniden kabul alınır.
      </p>

      <h2>10. Hukuk, Bildirim ve İletişim</h2>
      <p>
        Türkiye Cumhuriyeti hukuku uygulanır. Emredici yetki kuralları ve uygulanması gereken dava
        şartı arabuluculuk hükümleri saklıdır. Bildirimler hesap e-postası veya platform üzerinden
        yapılabilir. İletişim: {LEGAL.email}, {LEGAL.phone}, {LEGAL.address}.
      </p>
    </>
  );
}
