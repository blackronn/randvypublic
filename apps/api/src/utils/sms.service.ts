export interface SmsProvider {
  sendSMS(to: string, message: string): Promise<void>;
}

export class ConsoleSmsProvider implements SmsProvider {
  async sendSMS(to: string, message: string): Promise<void> {
    console.log('[sms:console]', { to, message });
  }
}

export class NetGsmProvider implements SmsProvider {
  private usercode: string;
  private password: string;
  private msgheader: string;

  constructor() {
    this.usercode = process.env.NETGSM_USERCODE ?? '';
    this.password = process.env.NETGSM_PASSWORD ?? '';
    this.msgheader = process.env.NETGSM_MSGHEADER ?? 'APPOINTLY';
  }

  async sendSMS(to: string, message: string): Promise<void> {
    // TODO: NetGSM REST entegrasyonu tamamlanacak
    // GET https://api.netgsm.com.tr/sms/send/get
    // ?usercode=&password=&gsmno=&message=&msgheader=
    const params = new URLSearchParams({
      usercode: this.usercode,
      password: this.password,
      gsmno: to.replace(/\D/g, ''),
      message,
      msgheader: this.msgheader,
    });

    // GÜVENLİK: usercode/password query string'de taşınıyor — URL'yi ASLA loglama
    // (kimlik bilgileri log'a düşerdi). Sadece hedef numarayı maskeleyerek logla.
    const maskedTo = to.replace(/\D/g, '').replace(/^(\d{2})\d+(\d{2})$/, '$1****$2');
    void params; // TODO: gerçek gönderimde fetch(url) — url loglanmayacak
    console.log('[sms:netgsm] TODO — gönderime hazır. Hedef:', maskedTo);
  }
}

function createSmsProvider(): SmsProvider {
  const provider = process.env.SMS_PROVIDER ?? 'console';
  if (provider === 'netgsm') {
    return new NetGsmProvider();
  }
  return new ConsoleSmsProvider();
}

const provider = createSmsProvider();

/** Otomatik onaylanan veya owner/staff tarafindan onaylanan randevu. */
export function appointmentConfirmedSMS(
  businessName: string,
  date: string,
  time: string,
  serviceName?: string,
): string {
  const svc = serviceName ? ` (${serviceName})` : '';
  return `Randvy: ${businessName} randevunuz onaylandi.${svc} Tarih: ${date} ${time}. Iptal icin uygulamayi kullanin.`;
}

/** Manuel onay bekleyen yeni randevu — auto-confirm KAPALI isletmeler icin. */
export function appointmentRequestedSMS(
  businessName: string,
  date: string,
  time: string,
  serviceName?: string,
): string {
  const svc = serviceName ? ` (${serviceName})` : '';
  return `Randvy: ${businessName} icin randevu talebiniz alindi.${svc} Tarih: ${date} ${time}. Isletme onayindan sonra kesinlesecek.`;
}

export function appointmentReminderSMS(
  businessName: string,
  date: string,
  time: string,
): string {
  return `Randvy hatirlatma: Yarin ${businessName} randevunuz var. ${date} ${time}`;
}

export function appointmentCancelledSMS(businessName: string): string {
  return `Randvy: ${businessName} randevunuz iptal edildi.`;
}

export async function sendSMS(to: string, message: string): Promise<void> {
  if (!to) {
    console.warn('[sms] Telefon numarası yok, atlanıyor');
    return;
  }
  try {
    await provider.sendSMS(to, message);
  } catch (err) {
    console.error('[sms] Gönderim hatası:', err);
  }
}
