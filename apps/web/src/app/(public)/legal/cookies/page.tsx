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
      <table>
        <thead><tr><th>Ad</th><th>Teknoloji</th><th>Amaç</th><th>Süre</th></tr></thead>
        <tbody>
          <tr><td>randvy_access / randvy_refresh</td><td>HttpOnly güvenli çerez</td><td>Kimlik doğrulama ve oturum yenileme</td><td>Erişim çerezi yaklaşık 15 dakika; yenileme çerezi yaklaşık 7 gün</td></tr>
          <tr><td>randvy_session</td><td>Çerez</td><td>Korunan sayfalara yönlendirme ipucu; kimlik token’ı içermez</td><td>En çok 30 gün</td></tr>
          <tr><td>appointly_refresh_token</td><td>localStorage</td><td>Oturum anahtarını güvenli şekilde yenileme</td><td>Çıkışa, iptale veya süresinin dolmasına kadar</td></tr>
          <tr><td>appointly_user</td><td>localStorage</td><td>Giriş yapan kullanıcının temel arayüz bilgileri</td><td>Çıkış yapılana kadar</td></tr>
          <tr><td>appointly-auth</td><td>localStorage</td><td>Kimlik doğrulama durumunun istemcide sürdürülmesi</td><td>Çıkış yapılana kadar</td></tr>
          <tr><td>pendingBusiness</td><td>localStorage</td><td>E-posta doğrulaması sırasında işletme kayıt formunu geçici koruma</td><td>İşletme oluşturulunca veya kullanıcı silinceye kadar</td></tr>
          <tr><td>randvy_cookie_notice_v1</td><td>localStorage</td><td>Bu bilgilendirmenin kapatıldığını hatırlama</td><td>Tarayıcı kaydı silinene kadar</td></tr>
        </tbody>
      </table>

      <h2>3. iyzico Ödeme Sayfası</h2>
      <p>
        Ödeme sırasında {LEGAL.paymentProvider} tarafından barındırılan sayfaya yönlendirilebilirsiniz.
        Bu sayfada ödeme güvenliği, dolandırıcılığın önlenmesi ve mevzuat yükümlülükleri için
        iyzico&apos;nun zorunlu çerezleri kullanılabilir. Bu kayıtlar ilgili ödeme kuruluşunun kendi politikalarına tabidir.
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
