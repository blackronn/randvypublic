import type { Metadata } from 'next';
import Link from 'next/link';
import { LEGAL } from '@/lib/legal-info';

export const metadata: Metadata = {
  title: 'Teslimat ve İade Şartları',
  description: `${LEGAL.brandName} dijital abonelik hizmeti için teslimat, aktivasyon ve iade esasları.`,
};

export default function DeliveryReturnsPage() {
  return (
    <>
      <h1>Teslimat ve İade Şartları</h1>
      <p>
        Bu metin, {LEGAL.brandName} üzerinden satın alınan dijital işletme aboneliklerinin nasıl teslim
        edildiğini, hangi durumlarda iade/değerlendirme yapıldığını ve güvenli ödeme koşullarını açıklar.
      </p>

      <h2>1. Hizmetin Niteliği</h2>
      <p>
        Randvy fiziksel ürün gönderimi yapmaz. Sunulan hizmet; işletme paneli, randevu ve yönetim
        araçlarına süreli dijital erişim sağlayan çevrimiçi abonelik hizmetidir.
      </p>

      <h2>2. Teslimat Şekli</h2>
      <ul>
        <li>Ödeme tamamlandıktan sonra hizmet dijital olarak aynı hesap üzerinde aktive edilir.</li>
        <li>Herhangi bir kargo, fiziksel sevkiyat veya kapıda teslim süreci bulunmaz.</li>
        <li>Erişim yetkileri ödeme doğrulaması sonrası otomatik olarak işletme hesabına tanımlanır.</li>
      </ul>

      <h2>3. Teslimat Süresi</h2>
      <p>
        Hizmet, normal koşullarda ödeme onayı alındıktan hemen sonra aktive edilir. Banka, ödeme
        kuruluşu veya güvenlik doğrulaması kaynaklı gecikmeler yaşanırsa aktivasyon süresi uzayabilir.
      </p>

      <h2>4. Ödeme Güvenliği</h2>
      <p>
        Web üzerinden yapılan kartlı ödemeler {LEGAL.paymentProvider} altyapısı üzerinden işlenir.
        Web sitesi SSL ile korunur; Randvy kart numarası, son kullanma tarihi veya CVV bilgisini
        kendi sistemlerinde saklamaz.
      </p>
      <p>
        Mobil uygulamadan uygulama içi satın alma ile alınan aboneliklerde tahsilat, kullanıcının
        Apple App Store veya Google Play hesabı üzerinden ilgili mağaza tarafından yapılır. Ödeme
        bilgileri mağazada tutulur ve Randvy bu bilgilere erişmez.
      </p>

      <h2>5. İade ve İnceleme Esasları</h2>
      <ul>
        <li>Mükerrer tahsilat, teknik hata veya hiç aktive edilemeyen abonelikler incelemeye alınır.</li>
        <li>İnceleme talepleri {LEGAL.email} adresine hesap bilgileri ve işlem detayıyla iletilmelidir.</li>
        <li>İade değerlendirmesi, ödeme kuruluşu kayıtları ve hizmet aktivasyon durumuna göre yapılır.</li>
        <li>
          Uygulama içi satın almalarda iade yetkisi ilgili mağazaya aittir; talepler Apple App Store
          veya Google Play üzerinden, mağazanın kendi iade koşullarına göre yapılır.
        </li>
      </ul>

      <h2>6. Cayma Hakkı ve Dijital Hizmet</h2>
      <p>
        İşletme aboneliği ticari kullanıma yöneliktir. Bu nedenle süreç, genel tüketici işlemlerinden
        farklı değerlendirilebilir. Emredici mevzuatın zorunlu tuttuğu haklar saklıdır. Detaylı hukuki
        çerçeve için <Link href="/legal/distance-sales">İşletme Abonelik Sözleşmesi</Link> esas alınır.
      </p>

      <h2>7. İletişim</h2>
      <ul>
        <li><strong>E-posta:</strong> {LEGAL.email}</li>
        <li><strong>Telefon:</strong> {LEGAL.phone}</li>
        <li><strong>Adres:</strong> {LEGAL.address}</li>
      </ul>
    </>
  );
}
