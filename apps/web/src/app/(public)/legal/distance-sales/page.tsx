import type { Metadata } from 'next';
import Link from 'next/link';
import { LEGAL } from '@/lib/legal-info';

export const metadata: Metadata = {
  title: 'İşletme Abonelik ve Mesafeli Hizmet Sözleşmesi',
  description: `${LEGAL.brandName} işletme aboneliği, ödeme ve otomatik yenileme koşulları.`,
};

export default function DistanceSalesPage() {
  return (
    <>
      <h1>İşletme Abonelik ve Mesafeli Hizmet Sözleşmesi</h1>
      <p>
        Bu çerçeve sözleşme, Randvy işletme yönetim hizmetinin elektronik ortamda satın alınmasına
        ilişkindir. Ödeme ekranında gösterilen plan, KDV dâhil tutar ve ödeme türü bu sözleşmenin
        işlem özelindeki ayrılmaz parçasıdır. Sürüm: <strong>{LEGAL.versions.businessSubscription}</strong>.
      </p>

      <h2>1. Hizmet Sağlayıcı</h2>
      <ul>
        <li><strong>Ad/Unvan:</strong> {LEGAL.companyName} ({LEGAL.legalForm})</li>
        <li><strong>Marka:</strong> {LEGAL.brandName}</li>
        <li><strong>Adres:</strong> {LEGAL.address}</li>
        <li><strong>Vergi dairesi:</strong> {LEGAL.taxOffice}</li>
        <li><strong>E-posta:</strong> {LEGAL.email}</li>
        <li><strong>Telefon:</strong> {LEGAL.phone}</li>
      </ul>

      <h2>2. Abone İşletme</h2>
      <p>
        Abone; işletme hesabıyla giriş yapan, ticari veya mesleki faaliyeti için plan seçip ödeme
        yapan işletme/yetkilidir. Hesap, işletme, sözleşme kabulü ve ödeme sırasında kaydedilen bilgiler abone bilgileridir.
      </p>

      <h2>3. Hizmetin Konusu</h2>
      <p>
        Abonelik; randevu ve takvim yönetimi, personel/hizmet tanımlama, müşteri ve işletme profili,
        raporlama, bildirim ve seçilen planda belirtilen diğer dijital işletme araçlarına süreli erişim sağlar.
      </p>

      <h2>4. Plan, Süre ve KDV Dâhil Fiyat</h2>
      <ul>
        <li>Tek seferlik planlar 1, 3, 6 veya 12 takvim aylık erişim sağlar ve seçilen dönemin KDV dâhil toplam bedeli peşin alınır.</li>
        <li>Aylık otomatik planın KDV dâhil aylık bedeli ödeme ekranında gösterilir ve iptal edilene kadar her fatura döneminde tahsil edilir.</li>
        <li>Plan özellikleri, para birimi, nihai fiyat ve ödeme türü ödeme onayından hemen önce gösterilir.</li>
        <li>Aktif veya iptal edilmiş ancak ödenmiş süresi devam eden abonelikte yeni satın alma yalnızca bitişe üç gün veya daha az kaldığında açılır.</li>
      </ul>

      <h2>5. Ödeme</h2>
      <p>
        Kartlı ödeme, {LEGAL.paymentProvider} altyapısı üzerinden işlenir. Randvy kart numarası,
        son kullanma tarihi veya güvenlik kodunu saklamaz. Ödeme sağlayıcısı işlemi güvenlik,
        dolandırıcılık önleme ve mevzuat kontrollerine tabi tutabilir.
      </p>

      <h2>6. Kuruluş ve Aktivasyon</h2>
      <p>
        Abone, işaretlenmemiş sözleşme kutusunu kendisi seçip ödeme yükümlülüğünü açıkça belirten
        butona bastığında sözleşme kurulur. Erişim, ödeme sağlayıcısından başarılı doğrulama
        alındıktan sonra aktive edilir. Kabul edilen sürüm, plan, KDV dâhil tutar, ödeme türü ve zaman delil olarak kaydedilir.
      </p>

      <h2>7. Otomatik Yenileme ve İptal</h2>
      <p>
        Aylık otomatik plan, abone iptal edene kadar aylık yenilenir. Abone panelden yenilemeyi
        iptal ettiğinde sonraki dönem için çekim yapılmaz; mevcut ödenmiş dönemin sonuna kadar erişim
        devam eder. Tek seferlik planlar otomatik yenilenmez.
      </p>

      <h2>8. Başarısız Ödeme, Askıya Alma ve Fesih</h2>
      <p>
        Ödeme reddedilir veya vadesinde alınamazsa otomatik yenileme gerçekleşmeyebilir ve ödenmiş
        süre sonunda ücretli özellikler askıya alınabilir. Sözleşme, hukuka aykırı kullanım, güvenlik
        riski, sahte işlem veya esaslı ihlalde haklı nedenle feshedilebilir.
      </p>

      <h2>9. Cayma, İade ve Ayıplı Hizmet</h2>
      <p>
        Abonelik işletmenin ticari/mesleki faaliyeti için sunulduğundan abone kural olarak tüketici
        sıfatıyla hareket etmez. Bu nedenle tüketici işlemlerine özgü cayma hükümleri otomatik olarak
        uygulanmaz. Emredici mevzuatın uygulanmasını zorunlu kıldığı haklar saklıdır. Mükerrer veya
        hatalı tahsilat ve hiç sunulamayan/ayıplı dijital hizmet talepleri {LEGAL.email} üzerinden incelenir.
      </p>

      <h2>10. Fatura ve Kayıtlar</h2>
      <p>
        Abone fatura için doğru unvan, adres ve vergi bilgilerini sağlamakla yükümlüdür. Elektronik
        ödeme, sözleşme kabulü ve abonelik kayıtları ilgili mali ve hukuki saklama süreleri boyunca tutulur.
      </p>

      <h2>11. Sorumluluk ve Mücbir Sebep</h2>
      <p>
        Emredici hukuk saklı kalmak üzere dolaylı zararlar, abonenin hatalı kullanımı, üçüncü taraf
        kesintileri veya işletmenin kendi müşteri/hizmet faaliyetlerinden Randvy sorumlu değildir.
        Doğal afet, altyapı kesintisi, kamu otoritesi işlemi ve makul kontrol dışındaki olaylarda yükümlülükler olay süresince askıya alınabilir.
      </p>

      <h2>12. Uyuşmazlık ve Bildirim</h2>
      <p>
        Türkiye Cumhuriyeti hukuku uygulanır; emredici yetki ve dava şartı arabuluculuk hükümleri
        saklıdır. Bildirimler hesap e-postası, platform veya {LEGAL.email} üzerinden yapılabilir.
        Genel üyelik kuralları için <Link href="/legal/terms">Kullanım ve Üyelik Koşulları</Link>&apos;nı inceleyiniz.
      </p>

      <h2>13. Yürürlük</h2>
      <p>
        Bu sürüm {LEGAL.lastUpdated} tarihinde yürürlüğe girer. İşlem özelindeki sözleşme, ödeme
        ekranındaki bilgilerin abone tarafından kabul edilmesiyle yürürlüğe girer.
      </p>
    </>
  );
}
