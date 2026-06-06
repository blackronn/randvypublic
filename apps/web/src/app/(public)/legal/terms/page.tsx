import type { Metadata } from 'next';
import Link from 'next/link';
import { LEGAL } from '@/lib/legal-info';

export const metadata: Metadata = {
  title: 'Kullanım Koşulları',
  description: `${LEGAL.brandName} kullanım koşulları ve üyelik sözleşmesi.`,
};

export default function TermsPage() {
  return (
    <>
      <h1>Kullanım Koşulları</h1>
      <p>
        Bu Kullanım Koşulları, {LEGAL.brandName} platformunu ({LEGAL.siteUrl} ve mobil uygulamaları)
        kullanımınıza ilişkin kuralları belirler. Platformu kullanarak bu koşulları kabul etmiş
        sayılırsınız.
      </p>

      <h2>1. Taraflar ve Tanımlar</h2>
      <ul>
        <li><strong>Platform:</strong> {LEGAL.brandName} tarafından işletilen randevu hizmeti.</li>
        <li><strong>Kullanıcı:</strong> randevu almak için platformu kullanan kişi.</li>
        <li><strong>İşletme:</strong> platform üzerinden hizmet ve randevu sunan işletme/yetkili.</li>
      </ul>

      <h2>2. Hizmetin Tanımı</h2>
      <p>
        {LEGAL.brandName}, kullanıcılar ile hizmet sunan işletmeleri bir araya getiren bir{' '}
        <strong>aracı randevu platformudur</strong>. Randevuya konu olan hizmet (saç, güzellik,
        sağlık vb.) doğrudan ilgili işletme tarafından verilir. {LEGAL.brandName} bu hizmetlerin
        sağlayıcısı değildir.
      </p>

      <h2>3. Üyelik ve Hesap Güvenliği</h2>
      <ul>
        <li>Üyelik sırasında verdiğiniz bilgilerin doğru ve güncel olması gerekir.</li>
        <li>Hesap parolanızın gizliliğinden ve hesabınızla yapılan işlemlerden siz sorumlusunuz.</li>
        <li>18 yaşından küçükler platformu yalnızca yasal temsilcilerinin izniyle kullanabilir.</li>
      </ul>

      <h2>4. Kullanıcı Yükümlülükleri</h2>
      <ul>
        <li>Aldığınız randevulara uymak veya zamanında iptal etmek,</li>
        <li>Yanıltıcı, hakaret içeren veya gerçeğe aykırı yorum/değerlendirme yapmamak,</li>
        <li>Platformu hukuka aykırı amaçlarla veya başkalarının haklarını ihlal edecek şekilde kullanmamak.</li>
      </ul>

      <h2>5. İşletme Yükümlülükleri</h2>
      <ul>
        <li>Sundukları hizmet, fiyat ve çalışma saatlerine ilişkin bilgileri doğru girmek,</li>
        <li>Onaylanan randevuları sunmak ve müşterilerle nazik iletişim kurmak,</li>
        <li>İlgili mevzuata (vergi, iş sağlığı, tüketici hakları vb.) uymak.</li>
      </ul>

      <h2>6. Değerlendirme ve İçerikler</h2>
      <p>
        Kullanıcı yorumları kullanıcıların kendi görüşleridir. {LEGAL.brandName}, hukuka aykırı veya
        yanıltıcı içerikleri kaldırma hakkını saklı tutar.
      </p>

      <h2>7. Fikri Mülkiyet</h2>
      <p>
        Platformun tasarımı, yazılımı, markası ve içerikleri {LEGAL.companyName}&rsquo;a aittir; izinsiz
        kullanılamaz, kopyalanamaz.
      </p>

      <h2>8. Sorumluluğun Sınırlandırılması</h2>
      <p>
        {LEGAL.brandName} aracı konumunda olduğundan, işletmeler tarafından sunulan hizmetlerin
        niteliğinden, gecikmesinden veya iptalinden doğrudan sorumlu değildir. Platform
        &ldquo;olduğu gibi&rdquo; sunulur; kesintisiz veya hatasız olacağı garanti edilmez.
      </p>

      <h2>9. Abonelik ve Ödemeler</h2>
      <p>
        İşletmelere yönelik abonelik paketlerine ilişkin satış koşulları{' '}
        <Link href="/legal/distance-sales">Mesafeli Satış Sözleşmesi</Link>&rsquo;nde düzenlenmiştir.
      </p>

      <h2>10. Fesih</h2>
      <p>
        Kullanıcı dilediği zaman hesabını kapatabilir. {LEGAL.brandName}, bu koşulları ihlal eden
        hesapları askıya alma veya kapatma hakkını saklı tutar.
      </p>

      <h2>11. Uygulanacak Hukuk ve Yetki</h2>
      <p>
        Bu koşullara Türkiye Cumhuriyeti hukuku uygulanır. Uyuşmazlıklarda tüketiciler için ilgili
        Tüketici Hakem Heyetleri ve Tüketici Mahkemeleri; diğer hâllerde {LEGAL.companyName}&rsquo;ın
        bulunduğu yer mahkemeleri ve icra daireleri yetkilidir.
      </p>

      <h2>12. Değişiklikler ve İletişim</h2>
      <p>
        Bu koşullar güncellenebilir; güncel sürüm bu sayfada yayımlanır. Sorularınız için{' '}
        <strong>{LEGAL.email}</strong> adresinden bize ulaşabilirsiniz.
      </p>
    </>
  );
}
