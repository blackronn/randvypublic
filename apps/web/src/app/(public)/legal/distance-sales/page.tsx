import type { Metadata } from 'next';
import Link from 'next/link';
import { LEGAL } from '@/lib/legal-info';

export const metadata: Metadata = {
  title: 'Mesafeli Satış Sözleşmesi',
  description: `${LEGAL.brandName} abonelik hizmetleri mesafeli satış sözleşmesi.`,
};

export default function DistanceSalesPage() {
  return (
    <>
      <h1>Mesafeli Satış Sözleşmesi</h1>
      <p>
        Bu sözleşme, 6502 sayılı Tüketicinin Korunması Hakkında Kanun ve Mesafeli Sözleşmeler
        Yönetmeliği uyarınca, {LEGAL.brandName} işletme abonelik paketlerinin elektronik ortamda
        satışına ilişkin tarafların hak ve yükümlülüklerini düzenler. Bu sözleşme yalnızca platforma
        ücretli abone olan <strong>işletmeler</strong> için geçerlidir; randevu alan kullanıcılar için
        herhangi bir ödeme yükümlülüğü doğurmaz.
      </p>

      <h2>1. Taraflar</h2>
      <h3>Satıcı (Hizmet Sağlayıcı)</h3>
      <ul>
        <li><strong>Unvan:</strong> {LEGAL.companyName}</li>
        <li><strong>Adres:</strong> {LEGAL.address}</li>
        <li><strong>E-posta:</strong> {LEGAL.email} · <strong>Telefon:</strong> {LEGAL.phone}</li>
        <li><strong>MERSİS / Vergi:</strong> {LEGAL.mersis} · {LEGAL.taxOffice} · {LEGAL.taxNo}</li>
      </ul>
      <h3>Alıcı (Abone İşletme)</h3>
      <p>
        Platforma üye olan ve abonelik satın alan işletme/yetkili. Alıcının bilgileri üyelik ve ödeme
        sırasında verdiği bilgilerdir.
      </p>

      <h2>2. Sözleşmenin Konusu</h2>
      <p>
        Alıcının, {LEGAL.brandName} platformunun işletme yönetim özelliklerinden (randevu yönetimi,
        takvim, personel/hizmet yönetimi vb.) yararlanmasını sağlayan dijital abonelik hizmetinin
        satışıdır.
      </p>

      <h2>3. Hizmet ve Ücret Bilgileri</h2>
      <ul>
        <li>Abonelik paketinin adı, kapsamı, süresi ve ücreti, satın alma adımında açıkça gösterilir.</li>
        <li>Belirtilen tüm ücretlere KDV dahildir.</li>
        <li>
          Abonelik bedeli, seçilen paketin <strong>tüm dönemi için tek seferde</strong> tahsil edilir
          (örneğin 3 aylık paket peşin alınır). Bu hizmette otomatik yenileme uygulanmaz; dönem
          sonunda abonelik kendiliğinden sona erer.
        </li>
      </ul>

      <h2>4. Ödeme</h2>
      <p>
        Ödemeler, ödeme kuruluşu Stripe altyapısı üzerinden kredi/banka kartı ile güvenli şekilde
        alınır. Kart bilgileri {LEGAL.brandName} tarafından saklanmaz.
      </p>

      <h2>5. İfa Süresi</h2>
      <p>
        Dijital içerik/hizmet niteliğindeki abonelik, ödemenin onaylanmasının ardından{' '}
        <strong>derhâl</strong> aktive edilir ve Alıcının kullanımına sunulur.
      </p>

      <h2>6. Cayma Hakkı</h2>
      <p>
        Mesafeli Sözleşmeler Yönetmeliği m.15/1-ğ uyarınca, elektronik ortamda anında ifa edilen
        hizmetler ve tüketiciye anında teslim edilen dijital içerikler cayma hakkının istisnasıdır.
        Abonelik, onayınızla derhâl aktive edildiğinden ve hizmetin ifasına başlandığından, ifaya
        başlandıktan sonra cayma hakkı kullanılamaz. Aboneliği başlatmadan önce bu durumu kabul etmiş
        sayılırsınız.
      </p>

      <h2>7. Sözleşmenin Süresi ve Feshi</h2>
      <p>
        Sözleşme, satın alınan abonelik dönemi boyunca geçerlidir. Alıcı, hesabı ve aboneliği
        platform üzerinden yönetebilir. Taraflar, mevzuata aykırılık hâlinde sözleşmeyi feshedebilir.
      </p>

      <h2>8. Uyuşmazlıkların Çözümü</h2>
      <p>
        Bu sözleşmeden doğan uyuşmazlıklarda, Ticaret Bakanlığınca ilan edilen parasal sınırlar
        dâhilinde Tüketici Hakem Heyetleri ile Tüketici Mahkemeleri yetkilidir.
      </p>

      <h2>9. İletişim</h2>
      <p>
        Abonelik ve ödemelere ilişkin sorularınız için <strong>{LEGAL.email}</strong> adresinden bize
        ulaşabilirsiniz. Genel kullanım kuralları için{' '}
        <Link href="/legal/terms">Kullanım Koşulları</Link>&rsquo;nı inceleyebilirsiniz.
      </p>
    </>
  );
}
