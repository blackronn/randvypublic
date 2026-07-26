import type { Metadata } from 'next';
import { LEGAL } from '@/lib/legal-info';

export const metadata: Metadata = {
  title: 'Hesap ve Veri Silme Talebi',
  description: 'Randvy hesabınızı veya hesabınızla ilişkili verileri silme talebi adımları.',
};

export default function AccountDeletionPage() {
  return (
    <>
      <h1>Randvy Hesap ve Veri Silme Talebi</h1>
      <p>
        Randvy hesabınızın ve hesapla ilişkili kişisel verilerin silinmesini veya hesabınızı
        kapatmadan yalnızca belirli verilerinizin silinmesini talep edebilirsiniz.
      </p>

      <h2>Hesabınızı ve ilişkili verileri silme</h2>
      <ol>
        <li>
          Randvy hesabınızda kayıtlı e-posta adresinden <strong>{LEGAL.email}</strong> adresine
          e-posta gönderin.
        </li>
        <li>E-postanın konu bölümüne “Randvy hesap silme talebi” yazın.</li>
        <li>Hesabınızda kayıtlı telefon numaranızı ve hesap türünüzü belirtin.</li>
        <li>
          Güvenliğiniz için talebin hesabın sahibi tarafından yapıldığını doğrulamamız gerekebilir.
        </li>
      </ol>
      <p>
        Doğrulanan talepler en kısa sürede ve en geç 30 gün içinde sonuçlandırılır. İşlem
        tamamlandığında kayıtlı iletişim adresinize bilgi verilir.
      </p>

      <h2>Silinen veriler</h2>
      <ul>
        <li>Hesap profili, iletişim ve oturum bilgileri,</li>
        <li>Cihaz bildirim bağlantıları ve tercihleri,</li>
        <li>Favoriler ile hukuken saklanması gerekmeyen profil ve işletme içerikleri,</li>
        <li>Hukuki veya operasyonel zorunluluk bulunmayan diğer hesap verileri.</li>
      </ul>

      <h2>Saklanabilecek veriler ve süreler</h2>
      <p>
        Fatura, ödeme, abonelik, sözleşme ve ticari işlem kayıtları; vergi ve ticaret mevzuatındaki
        yükümlülükler nedeniyle ilgili kaydın niteliğine göre en fazla 10 yıl saklanabilir. Devam
        eden bir uyuşmazlık, dolandırıcılık incelemesi veya yetkili makam talebi bulunan kayıtlar,
        ilgili süreç ve yasal zamanaşımı süresi sona erene kadar tutulabilir. Bu sürelerin sonunda
        veriler silinir, yok edilir veya anonim hâle getirilir.
      </p>
      <p>
        Kimliği belirlenemez hâle getirilmiş anonim istatistikler kullanıcı hesabıyla
        ilişkilendirilmeden saklanabilir.
      </p>

      <h2>Hesabı silmeden belirli verileri silme</h2>
      <p>
        Hesabınızı kapatmadan profil görseli, konum, yorum veya diğer belirli verilerinizin
        silinmesini de talep edebilirsiniz. Kayıtlı e-posta adresinizden <strong>{LEGAL.email}</strong>{' '}
        adresine “Randvy veri silme talebi” konusuyla e-posta gönderip silinmesini istediğiniz veri
        türlerini belirtin. Hukuken saklanması zorunlu kayıtlar yukarıdaki sürelerle sınırlı olarak
        korunur.
      </p>
    </>
  );
}
