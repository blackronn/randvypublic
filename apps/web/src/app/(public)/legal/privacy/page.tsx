import type { Metadata } from 'next';
import Link from 'next/link';
import { LEGAL } from '@/lib/legal-info';

export const metadata: Metadata = {
  title: 'KVKK Aydınlatma Metni ve Gizlilik Politikası',
  description: `${LEGAL.brandName} kişisel verilerin işlenmesi ve korunması hakkında aydınlatma metni.`,
};

export default function PrivacyPage() {
  return (
    <>
      <h1>KVKK Aydınlatma Metni ve Gizlilik Politikası</h1>
      <p>
        Bu metin; ziyaretçiler, üyeler, misafir randevu sahipleri, işletme sahipleri, personel ve
        işletmelerce sisteme kaydedilen müşteriler için 6698 sayılı Kişisel Verilerin Korunması
        Kanunu&apos;nun 10. maddesi kapsamında hazırlanmıştır.
      </p>
      <p>
        Bu metin yalnızca bilgilendirme amaçlıdır ve onayınıza sunulmaz. Kişisel Verileri Koruma
        Kurulu&apos;nun 18.02.2026 tarihli ve 2026/347 sayılı ilke kararı uyarınca aydınlatma metni ile
        açık rıza metni ayrı ayrı düzenlenir. Açık rıza gerektiren bir işleme olduğunda, rızanız ayrı
        bir metin ve ayrı bir onay adımıyla talep edilir.
      </p>

      <h2>1. Veri Sorumlusu</h2>
      <ul>
        <li><strong>Veri sorumlusu:</strong> {LEGAL.companyName} ({LEGAL.legalForm})</li>
        <li><strong>Marka:</strong> {LEGAL.brandName}</li>
        <li><strong>Adres:</strong> {LEGAL.address}</li>
        <li><strong>Vergi dairesi:</strong> {LEGAL.taxOffice}</li>
        <li><strong>E-posta:</strong> {LEGAL.email}</li>
        <li><strong>Telefon:</strong> {LEGAL.phone}</li>
      </ul>

      <h2>2. İşlenen Veri Kategorileri</h2>
      <ul>
        <li><strong>Kimlik ve iletişim:</strong> ad, soyad, e-posta, telefon.</li>
        <li><strong>Hesap ve güvenlik:</strong> parola özeti, oturum ve yenileme anahtarları, IP adresi, cihaz/tarayıcı bilgisi, giriş ve güvenlik kayıtları.</li>
        <li><strong>Randevu ve müşteri işlemleri:</strong> işletme, hizmet, personel, tarih/saat, durum, notlar, geçmiş, yorum, puan ve favoriler.</li>
        <li><strong>İşletme yönetimi:</strong> işletme profili, adres ve koordinatlar, çalışma saatleri, hizmet/fiyat, personel, müşteri notları ve etiketleri, kasa/checkout kayıtları ve sosyal bağlantılar.</li>
        <li><strong>Görsel veriler:</strong> profil, personel, kapak ve galeri görselleri.</li>
        <li><strong>Konum:</strong> izin verilmesi hâlinde yaklaşık veya hassas cihaz konumu ile işletme koordinatları.</li>
        <li><strong>Bildirim:</strong> cihaz push tokenı, bildirim içeriği, gönderim ve teslim kayıtları.</li>
        <li><strong>Finans ve abonelik:</strong> plan, KDV dâhil tutar, para birimi, ödeme/abonelik durumu, işlem referansı, yenileme ve iptal bilgileri. Uygulama içi satın almalarda ayrıca mağaza abonelik kimliği, satın alma/işlem tanımlayıcısı, deneme süresi ve yenileme durumu işlenir. Kart numarası ve güvenlik kodu Randvy tarafından saklanmaz.</li>
        <li><strong>Hukuki işlem ve destek:</strong> sözleşme kabul sürümü/zamanı, talep ve şikâyetler, yönetici işlem ve denetim kayıtları.</li>
      </ul>

      <h2>3. İşleme Amaçları ve Hukuki Sebepler</h2>
      <ul>
        <li><strong>Sözleşmenin kurulması ve ifası:</strong> üyelik, randevu, işletme yönetimi, abonelik, ödeme ve destek hizmetlerinin sunulması.</li>
        <li><strong>Hukuki yükümlülük:</strong> mali, ödeme, tüketici, elektronik ticaret ve yetkili kurum taleplerinin karşılanması.</li>
        <li><strong>Bir hakkın tesisi, kullanılması veya korunması:</strong> sözleşme ve ödeme delillerinin, uyuşmazlık ve kötüye kullanım kayıtlarının tutulması.</li>
        <li><strong>Meşru menfaat:</strong> güvenlik, dolandırıcılığın önlenmesi, hata giderme, hizmet kalitesi ve operasyon raporlaması.</li>
        <li><strong>Açık rıza:</strong> yalnızca işlemenin başka bir hukuki sebebe dayanmadığı isteğe bağlı işlemlerde, ayrı bir metin ve ayrı bir onay adımıyla alınır. Bu metnin okunması veya kabulü açık rıza yerine geçmez.</li>
      </ul>

      <h2>4. Toplama Yöntemleri</h2>
      <p>
        Veriler; web ve mobil formları, üyelik ve randevu işlemleri, işletme/personel girişleri,
        ödeme ekranları, destek kanalları, cihaz izinleri, zorunlu depolama teknolojileri ve sunucu
        güvenlik kayıtları üzerinden otomatik veya kısmen otomatik yollarla toplanır.
      </p>

      <h2>5. Aktarım Yapılan Alıcı Grupları</h2>
      <ul>
        <li><strong>Randevu alınan işletme ve yetkili personel:</strong> hizmetin planlanması ve iletişim için kimlik, iletişim ve randevu verileri.</li>
        <li><strong>Altyapı, barındırma ve depolama sağlayıcıları:</strong> uygulamanın çalışması, yedekleme, görsel sunumu ve güvenlik için gerekli veriler.</li>
        <li><strong>{LEGAL.paymentProvider}:</strong> web üzerinden kartlı ödeme alınması, dolandırıcılığın önlenmesi ve ödeme mevzuatındaki yükümlülükler için işlem ve müşteri bilgileri.</li>
        <li><strong>Apple ve Google:</strong> mobil uygulamada uygulama içi satın alma ile abonelik alındığında ödemenin tahsili, aboneliğin yönetimi ve iade süreçleri ilgili mağaza tarafından yürütülür; Randvy&apos;ye yalnızca abonelik durumu ve işlem tanımlayıcıları iletilir.</li>
        <li><strong>{LEGAL.iapProvider}:</strong> uygulama içi satın alma abonelik durumunun doğrulanması, yenileme/iptal olaylarının Randvy hesabına işlenmesi için abonelik ve işlem kayıtları.</li>
        <li><strong>E-posta, SMS ve WhatsApp sağlayıcıları:</strong> doğrulama, parola, randevu ve işlem bildirimlerinin iletilmesi için iletişim ve mesaj verileri.</li>
        <li><strong>Expo/Firebase veya eşdeğer push altyapısı:</strong> cihaz bildirimlerinin iletilmesi için cihaz tokenı ve bildirim içeriği.</li>
        <li><strong>Google hizmetleri:</strong> kullanıcı tercih ettiğinde adres/harita araması ve cihaz takvimine aktarım için gerekli veriler.</li>
        <li><strong>Danışmanlar ve yetkili kurumlar:</strong> hukuki yükümlülük, denetim ve uyuşmazlıkların yürütülmesi için gerekli bilgiler.</li>
      </ul>

      <h2>6. Yurt Dışına Aktarım</h2>
      <p>
        Bazı altyapı, bildirim, iletişim, harita veya uygulama içi satın alma sağlayıcılarının
        sistemleri yurt dışında olabilir. Uygulama içi satın alma kullanıldığında abonelik ve işlem
        verileri Apple, Google ve {LEGAL.iapProvider} sistemleri üzerinden yurt dışında işlenir.
        Yurt dışına aktarım gereken hâllerde işlem, KVKK&apos;nın 9. maddesinde izin verilen yeterlilik
        kararı, uygun güvence veya arızi aktarım şartlarından uygulanabilir olanına dayanılarak ve
        gerekli teknik/idari tedbirler alınarak gerçekleştirilir. Kullanılan sağlayıcı ve aktarım
        mekanizması değişirse bu metin güncellenir.
      </p>

      <h2>7. Saklama ve İmha</h2>
      <ul>
        <li>Hesap ve işletme verileri hesap/üyelik sürdüğü ve hukuki talepler için gerekli olduğu sürece,</li>
        <li>Randevu ve müşteri işlem kayıtları hizmet, uyuşmazlık ve ispat ihtiyacı devam ettiği sürece,</li>
        <li>Ödeme, sözleşme kabulü ve mali kayıtlar ilgili kanuni saklama süreleri boyunca,</li>
        <li>Güvenlik kayıtları risk ve zamanaşımı ihtiyaçlarıyla ölçülü süre boyunca,</li>
        <li>Görseller ve cihaz tokenları ilgili profil/cihaz bağlantısı sona erene kadar</li>
      </ul>
      <p>saklanır; süre sonunda silinir, yok edilir veya anonim hâle getirilir.</p>

      <h2>8. Veri Güvenliği</h2>
      <p>
        HTTPS, parola özetleme, rol ve işletme bazlı yetkilendirme, erişim sınırlandırması, işlem
        kayıtları, yedekleme ve sağlayıcı güvenlik kontrolleri gibi ölçülü teknik ve idari tedbirler
        uygulanır. Güvenlik şüphesi {LEGAL.email} adresine bildirilebilir.
      </p>

      <h2>9. KVKK Kapsamındaki Haklarınız</h2>
      <p>
        KVKK&apos;nın 11. maddesi kapsamında verinizin işlenip işlenmediğini öğrenme; bilgi,
        düzeltme, şartları varsa silme/yok etme ve aktarılanlara bildirim isteme; otomatik analiz
        sonucuna itiraz etme ve hukuka aykırı işleme nedeniyle zararın giderilmesini talep etme
        haklarına sahipsiniz.
      </p>

      <h2>10. Başvuru Usulü</h2>
      <p>
        Başvurunuzu, hesabınızda daha önce kayıtlı e-posta adresinizden{' '}
        <strong>{LEGAL.email}</strong> adresine iletebilirsiniz. Kanun&apos;un öngördüğü diğer
        başvuru yollarını (kayıtlı elektronik posta, güvenli elektronik imza, mobil imza veya yazılı
        başvuru) kullanmak isterseniz, tebligata esas iletişim bilgisini aynı e-posta adresinden
        talep edebilirsiniz. Başvuruda ad, soyad, iletişim bilgisi, talebin konusu ve kimliği
        doğrulamaya yeterli bilgiler bulunmalıdır. Başvurular en kısa sürede ve en geç 30 gün içinde
        sonuçlandırılır.
      </p>

      <h2>11. Google API Hizmetleri Kullanıcı Verileri</h2>
      <p>
        Kullanıcı Google Takvim entegrasyonunu kendi isteğiyle etkinleştirdiğinde Randvy; kullanıcının
        Google hesap e-posta adresini, verdiği OAuth izinlerini, erişim ve yenileme anahtarlarını,
        ana takvim kimliğini, anahtarların geçerlilik süresini ve Randvy tarafından oluşturulan
        Google Takvim etkinliklerinin kimliklerini işler.
      </p>
      <p>
        OAuth erişim ve yenileme anahtarları şifrelenmiş şekilde saklanır. Randvy, kullanıcının
        Google Takviminde bulunan Randvy dışındaki mevcut etkinlikleri okumaz veya analiz etmez.
        Google Takvim erişimi yalnızca Randvy randevularına ait etkinlikleri oluşturmak,
        güncellemek ve iptal edilen etkinlikleri silmek amacıyla kullanılır.
      </p>
      <p>
        Google Takvim&apos;e aktarılan etkinlikler aşağıdaki bilgileri içerebilir:
      </p>
      <ul>
        <li>Müşterinin adı ve iletişim bilgileri,</li>
        <li>İşletme, hizmet ve personel bilgileri,</li>
        <li>Randevu tarihi, saati, süresi ve durumu,</li>
        <li>İşletme adresi, randevu ücreti ve randevu notları.</li>
      </ul>
      <p>
        Ham Google kullanıcı verileri reklam şirketlerine, veri aracılarına, bağımsız pazarlama
        kuruluşlarına veya bilgi satıcılarına satılmaz, aktarılmaz ya da açıklanmaz. Bu veriler;
        yalnızca entegrasyonun çalışması için Google hizmetleri ile Randvy adına barındırma,
        veritabanı, güvenlik ve yedekleme hizmeti sunan altyapı sağlayıcıları tarafından, hizmetin
        sunulmasıyla sınırlı olarak işlenebilir. Bu sağlayıcıların verileri kendi bağımsız amaçları
        için kullanmasına izin verilmez.
      </p>
      <p>
        Toplulaştırılmış, anonimleştirilmiş veya Google kullanıcı verilerinden türetilmiş bilgiler;
        reklam, pazarlama, yeniden hedefleme, kredi değerlendirmesi veya veri satışı amacıyla üçüncü
        taraflarla paylaşılmaz. Kişisel içerik barındırmayan toplu teknik ölçümler yalnızca güvenlik,
        hata giderme, kapasite planlama ve hizmet güvenilirliğini geliştirmek amacıyla Randvy&apos;nin
        iç operasyonlarında kullanılabilir.
      </p>
      <p>
        Kullanıcı, uygulamadaki <strong>Google Takvim bağlantısını kaldır</strong> seçeneğini
        kullanarak entegrasyonu sonlandırabilir. Bağlantı kaldırıldığında Randvy&apos;de saklanan Google
        OAuth anahtarları, bağlantı bilgileri ve etkinlik eşleştirme kayıtları silinir. Kullanıcı
        ayrıca Google hesabının güvenlik ayarlarından Randvy&apos;ye verdiği erişimi iptal edebilir.
      </p>
      <p>
        Randvy&apos;nin Google API&apos;lerinden aldığı bilgileri kullanması ve diğer uygulamalara aktarması,
        Sınırlı Kullanım gereklilikleri dâhil olmak üzere Google API Hizmetleri Kullanıcı Verileri
        Politikası&apos;na uygundur.
      </p>
      <p lang="en">
        Randvy&apos;s use and transfer to any other app of information received from Google APIs will
        adhere to the Google API Services User Data Policy, including the Limited Use requirements.
      </p>

      <h2>12. Çerezler ve Güncellemeler</h2>
      <p>
        Tarayıcı depolama teknolojileri için <Link href="/legal/cookies">Çerez Politikası</Link>&apos;nı
        inceleyebilirsiniz. Bu metin hizmet veya mevzuat değiştiğinde güncellenir. Son güncelleme:{' '}
        <strong>{LEGAL.lastUpdated}</strong>.
      </p>
    </>
  );
}
