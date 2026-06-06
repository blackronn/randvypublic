import type { Metadata } from 'next';
import Link from 'next/link';
import { LEGAL } from '@/lib/legal-info';

export const metadata: Metadata = {
  title: 'Gizlilik Politikası ve KVKK Aydınlatma Metni',
  description: `${LEGAL.brandName} kişisel verilerin korunması ve gizlilik politikası.`,
};

export default function PrivacyPage() {
  return (
    <>
      <h1>Gizlilik Politikası ve KVKK Aydınlatma Metni</h1>
      <p>
        Bu metin, 6698 sayılı Kişisel Verilerin Korunması Kanunu (&ldquo;KVKK&rdquo;) kapsamında,{' '}
        {LEGAL.brandName} platformunu kullanan ziyaretçi, üye, müşteri ve işletme yetkililerinin
        kişisel verilerinin nasıl işlendiğini açıklar.
      </p>

      <h2>1. Veri Sorumlusu</h2>
      <p>
        Kişisel verileriniz, veri sorumlusu sıfatıyla aşağıdaki kişi/kuruluş tarafından işlenmektedir:
      </p>
      <ul>
        <li><strong>Unvan:</strong> {LEGAL.companyName}</li>
        <li><strong>Adres:</strong> {LEGAL.address}</li>
        <li><strong>E-posta:</strong> {LEGAL.email}</li>
        <li><strong>Telefon:</strong> {LEGAL.phone}</li>
        <li><strong>MERSİS / Vergi:</strong> {LEGAL.mersis} · {LEGAL.taxOffice} · {LEGAL.taxNo}</li>
        <li><strong>{LEGAL.verbis}</strong></li>
      </ul>

      <h2>2. İşlenen Kişisel Veriler</h2>
      <p>Platformu kullanım şeklinize göre aşağıdaki veri kategorileri işlenebilir:</p>
      <ul>
        <li><strong>Kimlik:</strong> ad, soyad.</li>
        <li><strong>İletişim:</strong> e-posta adresi, telefon numarası.</li>
        <li><strong>Müşteri işlem:</strong> randevu geçmişi, seçilen hizmetler, değerlendirme ve yorumlar.</li>
        <li><strong>İşletme bilgileri (işletme üyeleri için):</strong> işletme adı, adresi, çalışma saatleri, personel ve hizmet bilgileri.</li>
        <li><strong>Finansal / ödeme:</strong> abonelik ödemeleri ödeme kuruluşu (Stripe) üzerinden alınır. Kart bilgileriniz tarafımızca <strong>saklanmaz</strong>; yalnızca ödemenin durumu ve tutarı işlenir.</li>
        <li><strong>İşlem güvenliği:</strong> giriş kayıtları, oturum (token) bilgileri, IP adresi.</li>
      </ul>
      <p>
        Reklam, profilleme veya üçüncü taraf takip amacıyla veri toplamıyoruz. Bu konudaki çerez
        kullanımı için <Link href="/legal/cookies">Çerez Politikası</Link>&rsquo;na bakınız.
      </p>

      <h2>3. Kişisel Verilerin İşlenme Amaçları</h2>
      <ul>
        <li>Üyelik oluşturulması ve hesabın yönetilmesi,</li>
        <li>Randevu hizmetinin sunulması, randevuların oluşturulması ve takibi,</li>
        <li>İşletmeler ile müşteriler arasındaki iletişimin ve organizasyonun sağlanması,</li>
        <li>Abonelik satışı ve ödeme süreçlerinin yürütülmesi,</li>
        <li>Bilgilendirme ve işlem (randevu onayı/hatırlatma) bildirimlerinin gönderilmesi,</li>
        <li>Yasal yükümlülüklerin yerine getirilmesi ve hukuki taleplerin karşılanması,</li>
        <li>Platform güvenliğinin ve hizmet kalitesinin sağlanması.</li>
      </ul>

      <h2>4. İşlemenin Hukuki Sebepleri</h2>
      <p>Kişisel verileriniz KVKK m.5 uyarınca aşağıdaki hukuki sebeplere dayanılarak işlenir:</p>
      <ul>
        <li><strong>Sözleşmenin kurulması/ifası:</strong> üyelik, randevu ve abonelik hizmetlerinin sunulması (m.5/2-c).</li>
        <li><strong>Hukuki yükümlülük:</strong> vergi, ticaret ve tüketici mevzuatından doğan yükümlülükler (m.5/2-ç).</li>
        <li><strong>Meşru menfaat:</strong> platform güvenliği ve hizmetin iyileştirilmesi (m.5/2-f).</li>
        <li><strong>Açık rıza:</strong> yalnızca rıza gerektiren hâllerde (örn. ticari elektronik ileti tercihleri) talep edilir.</li>
      </ul>

      <h2>5. Kişisel Verilerin Toplanma Yöntemi</h2>
      <p>
        Verileriniz; üyelik ve randevu formları, işletme kayıt süreci, platform üzerinden yaptığınız
        işlemler ve otomatik sistemler (sunucu kayıtları, zorunlu çerezler) aracılığıyla elektronik
        ortamda toplanır.
      </p>

      <h2>6. Kişisel Verilerin Aktarılması</h2>
      <p>
        Verileriniz, yalnızca hizmetin sunulması için gerekli olduğu ölçüde aşağıdaki taraflarla
        paylaşılabilir:
      </p>
      <ul>
        <li><strong>Randevu alınan işletmeler:</strong> randevunuzun gerçekleştirilebilmesi için ad/soyad, iletişim ve randevu bilgileri ilgili işletmeyle paylaşılır.</li>
        <li><strong>Hizmet sağlayıcılar:</strong> barındırma (hosting), altyapı ve ödeme hizmeti sağlayıcıları (örn. ödeme için Stripe).</li>
        <li><strong>Yetkili kurumlar:</strong> hukuken yetkili kamu kurum ve kuruluşları talep ettiğinde.</li>
      </ul>
      <p>
        <strong>Yurt dışına aktarım:</strong> Kullanılan ödeme ve bulut/barındırma altyapıları
        yurt dışında bulunan sunucuları kullanabilir. Bu aktarımlar KVKK m.9 hükümleri çerçevesinde
        ve gerekli güvenlik tedbirleri alınarak gerçekleştirilir.
      </p>

      <h2>7. Saklama Süreleri</h2>
      <p>
        Kişisel verileriniz, işleme amacının gerektirdiği süre ve ilgili mevzuatta öngörülen yasal
        saklama süreleri (örn. ticari ve mali kayıtlar için ilgili mevzuat süreleri) boyunca saklanır.
        Süre sonunda veriler silinir, yok edilir veya anonim hâle getirilir.
      </p>

      <h2>8. Veri Güvenliği</h2>
      <p>
        Verilerinizin güvenliği için yetkilendirme, şifreli iletişim (HTTPS), parolaların geri
        döndürülemez biçimde saklanması ve erişim sınırlandırması gibi idari ve teknik tedbirler
        uygulanır.
      </p>

      <h2>9. İlgili Kişinin Hakları (KVKK m.11)</h2>
      <p>KVKK kapsamında her zaman aşağıdaki haklara sahipsiniz:</p>
      <ul>
        <li>Kişisel verinizin işlenip işlenmediğini öğrenme,</li>
        <li>İşlenmişse buna ilişkin bilgi talep etme,</li>
        <li>İşlenme amacını ve amacına uygun kullanılıp kullanılmadığını öğrenme,</li>
        <li>Yurt içinde/dışında aktarıldığı üçüncü kişileri bilme,</li>
        <li>Eksik/yanlış işlenmişse düzeltilmesini isteme,</li>
        <li>Şartlar oluştuğunda silinmesini/yok edilmesini isteme,</li>
        <li>Düzeltme/silme işlemlerinin aktarıldığı kişilere bildirilmesini isteme,</li>
        <li>Otomatik analiz sonucu aleyhinize bir sonuç çıkmasına itiraz etme,</li>
        <li>Kanuna aykırı işleme nedeniyle zarara uğramanız hâlinde zararın giderilmesini talep etme.</li>
      </ul>

      <h2>10. Başvuru Yöntemi</h2>
      <p>
        Haklarınıza ilişkin taleplerinizi <strong>{LEGAL.kvkkEmail}</strong> e-posta adresine veya{' '}
        {LEGAL.address} adresine yazılı olarak iletebilirsiniz. Başvurularınız, talebin niteliğine
        göre en geç 30 gün içinde sonuçlandırılır.
      </p>

      <h2>11. Değişiklikler</h2>
      <p>
        Bu metin, mevzuat değişiklikleri veya hizmetlerimizdeki güncellemeler doğrultusunda
        güncellenebilir. Güncel sürüm her zaman bu sayfada yayımlanır.
      </p>
    </>
  );
}
