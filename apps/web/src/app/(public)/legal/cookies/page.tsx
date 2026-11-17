import type { Metadata } from 'next';
import Link from 'next/link';
import { LEGAL } from '@/lib/legal-info';

export const metadata: Metadata = {
  title: 'Çerez ve Yerel Depolama Politikası',
  description: `${LEGAL.brandName} zorunlu çerez ve tarayıcı depolama politikası.`,
};

export default function CookiesPage() {
  return (
    <>
      <h1>Çerez ve Yerel Depolama Politikası</h1>
      <p>
        Bu politika, {LEGAL.siteUrl} üzerinde kullanılan çerez ve tarayıcı depolama teknolojilerini
        açıklar. Son güncelleme: <strong>{LEGAL.lastUpdated}</strong>.
      </p>

      <h2>1. Kullanım Amacı</h2>
      <p>
        Randvy hâlihazırda oturum, güvenlik, kayıt akışının devamı ve bilgilendirme tercihinin
        hatırlanması için zorunlu teknolojiler kullanır. Kaynak kodda etkin reklam, davranışsal
        profilleme, Google Analytics veya Meta Pixel entegrasyonu bulunmamaktadır.
      </p>

      <h2>2. Kullanılan Kayıtlar</h2>
      <p>
        Kayıtlar aşağıda kullanım amacına göre gruplanmıştır. Tamamı birinci taraf kayıttır; üçüncü
        taraf analiz, reklam veya izleme kaydı kullanılmaz.
      </p>
      <table>
        <thead><tr><th>Amaç</th><th>Teknoloji</th><th>Kapsam</th><th>Süre</th></tr></thead>
        <tbody>
          <tr>
            <td>Oturum açma, kimlik doğrulama ve güvenlik</td>
            <td>HttpOnly güvenli çerez ve tarayıcı depolama</td>
            <td>Oturum anahtarları yalnızca HttpOnly çerezde tutulur; tarayıcı depolamasında kimlik token’ı saklanmaz, giriş yapan kullanıcının temel arayüz bilgileri ve korunan sayfalara yönlendirme ipucu tutulur.</td>
            <td>Erişim çerezi yaklaşık 15 dakika, yenileme çerezi yaklaşık 7 gün; yönlendirme ipucu en çok 30 gün; istemci kayıtları çıkış yapılana kadar</td>
          </tr>
          <tr>
            <td>Kayıt akışının devamı</td>
            <td>Tarayıcı depolama</td>
            <td>E-posta doğrulaması sırasında işletme kayıt formunun geçici olarak korunması.</td>
            <td>İşletme oluşturulunca veya kullanıcı silinceye kadar</td>
          </tr>
          <tr>
            <td>Arayüz tercihleri</td>
            <td>Tarayıcı depolama</td>
            <td>Tema ve dil tercihi ile bu bilgilendirmenin kapatıldığının hatırlanması.</td>
            <td>Tarayıcı kaydı silinene kadar</td>
          </tr>
        </tbody>
      </table>
      <p>
        Uygulamanın önceki sürümlerinden cihazınızda kalmış oturum kayıtları, siteye girildiğinde
        otomatik olarak temizlenir.
      </p>

      <h2>3. Güvenli Ödeme Sayfası</h2>
      <p>
        Ödeme sırasında yetkili ödeme kuruluşu tarafından barındırılan güvenli sayfaya yönlendirilebilirsiniz.
        Bu sayfada ödeme güvenliği, dolandırıcılığın önlenmesi ve mevzuat yükümlülükleri için
        ödeme altyapısının zorunlu çerezleri kullanılabilir. Bu kayıtlar ilgili ödeme kuruluşunun kendi politikalarına tabidir.
      </p>

      <h2>4. Yönetim</h2>
      <p>
        Tarayıcı ayarlarından çerez ve yerel depolamayı silebilir veya engelleyebilirsiniz. Zorunlu
        kayıtların engellenmesi giriş, işletme kaydı ve ödeme dönüşü gibi işlevleri bozabilir.
        Zorunlu olmayan analiz veya reklam teknolojisi ileride eklenirse, kullanılmadan önce ayrı
        tercih/izin mekanizması sunulacaktır.
      </p>

      <h2>5. İletişim</h2>
      <p>
        Sorularınız için <strong>{LEGAL.email}</strong> adresine ulaşabilir; kişisel veri işleme
        ayrıntıları için <Link href="/legal/privacy">KVKK Aydınlatma Metni</Link>&apos;ni inceleyebilirsiniz.
      </p>
    </>
  );
}
