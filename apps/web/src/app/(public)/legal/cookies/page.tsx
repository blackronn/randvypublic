import type { Metadata } from 'next';
import Link from 'next/link';
import { LEGAL } from '@/lib/legal-info';

export const metadata: Metadata = {
  title: 'Çerez Politikası',
  description: `${LEGAL.brandName} çerez politikası ve kullanılan çerezler.`,
};

export default function CookiesPage() {
  return (
    <>
      <h1>Çerez Politikası</h1>
      <p>
        Bu politika, {LEGAL.brandName} platformunda hangi çerezlerin ve benzeri yerel depolama
        teknolojilerinin kullanıldığını açıklar.
      </p>

      <h2>1. Çerez Nedir?</h2>
      <p>
        Çerezler (cookies), bir web sitesini ziyaret ettiğinizde tarayıcınıza kaydedilen küçük metin
        dosyalarıdır. &ldquo;Yerel depolama&rdquo; (localStorage) ise verinin tarayıcınızda saklandığı
        benzer bir teknolojidir. Her ikisi de sitenin düzgün çalışması için kullanılabilir.
      </p>

      <h2>2. Yalnızca Zorunlu Çerez Kullanıyoruz</h2>
      <p>
        {LEGAL.brandName} <strong>yalnızca zorunlu (işlevsel) çerezleri</strong> kullanır.
        <strong> Reklam, pazarlama, profilleme veya üçüncü taraf takip (Google Analytics, Meta Pixel
        vb.) çerezleri kullanılmamaktadır.</strong> Zorunlu çerezler, sitenin temel işlevleri (giriş
        yapma, oturumun açık kalması, güvenlik) için gerekli olduğundan mevzuat gereği açık rıza
        gerektirmez.
      </p>

      <h2>3. Kullanılan Çerezler ve Yerel Depolama</h2>
      <table>
        <thead>
          <tr>
            <th>Ad</th>
            <th>Tür</th>
            <th>Amaç</th>
            <th>Süre</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>appointly_token</td>
            <td>Çerez + Yerel depolama (Zorunlu)</td>
            <td>Oturumu açık tutmak ve sayfa erişim güvenliğini sağlamak (giriş anahtarı)</td>
            <td>7 gün</td>
          </tr>
          <tr>
            <td>appointly_refresh_token</td>
            <td>Yerel depolama (Zorunlu)</td>
            <td>Oturumun güvenli şekilde yenilenmesi</td>
            <td>Çıkış yapılana kadar</td>
          </tr>
          <tr>
            <td>appointly_user</td>
            <td>Yerel depolama (Zorunlu)</td>
            <td>Giriş yapan kullanıcının temel bilgilerini hatırlama</td>
            <td>Çıkış yapılana kadar</td>
          </tr>
          <tr>
            <td>pendingBusiness</td>
            <td>Yerel depolama (Zorunlu / geçici)</td>
            <td>İşletme kaydı sırasında verilerin geçici tutulması</td>
            <td>Kayıt tamamlanınca silinir</td>
          </tr>
          <tr>
            <td>randvy_cookie_notice_v1</td>
            <td>Yerel depolama (Zorunlu)</td>
            <td>Çerez bilgilendirme şeridinin tekrar gösterilmemesi</td>
            <td>Kalıcı (siz silene kadar)</td>
          </tr>
        </tbody>
      </table>

      <h2>4. Ödeme Hizmeti Sağlayıcısı</h2>
      <p>
        Abonelik ödemeleri, ödeme kuruluşu Stripe üzerinden alınır. Ödeme adımında, işlemin güvenliği
        için Stripe&rsquo;ın kendi zorunlu çerezleri kullanılabilir. Kart bilgileriniz tarafımızca
        saklanmaz.
      </p>

      <h2>5. Çerezleri Yönetme</h2>
      <p>
        Tarayıcınızın ayarlarından çerezleri ve yerel depolamayı silebilir veya engelleyebilirsiniz.
        Ancak zorunlu çerezleri engellerseniz giriş yapma ve oturumun açık kalması gibi temel
        işlevler çalışmayabilir.
      </p>

      <h2>6. Diğer Bilgiler</h2>
      <p>
        Kişisel verilerinizin işlenmesi hakkında ayrıntılı bilgi için{' '}
        <Link href="/legal/privacy">Gizlilik Politikası ve KVKK Aydınlatma Metni</Link>&rsquo;ni
        inceleyebilirsiniz.
      </p>
    </>
  );
}
