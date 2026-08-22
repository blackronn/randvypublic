export interface SmsProvider {
  sendSMS(to: string, message: string): Promise<void>;
}

function maskPhoneNumber(to: string): string {
  const digits = to.replace(/\D/g, '');
  if (digits.length <= 4) {
    return '****';
  }

  return `${digits.slice(0, 2)}****${digits.slice(-2)}`;
}

export class ConsoleSmsProvider implements SmsProvider {
  async sendSMS(to: string, message: string): Promise<void> {
    console.log('[sms:console]', {
      to: maskPhoneNumber(to),
      length: message.length,
    });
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
    // TODO: NetGSM REST integration will be added later.
    // GET https://api.netgsm.com.tr/sms/send/get
    // ?usercode=&password=&gsmno=&message=&msgheader=
    const params = new URLSearchParams({
      usercode: this.usercode,
      password: this.password,
      gsmno: to.replace(/\D/g, ''),
      message,
      msgheader: this.msgheader,
    });

    // Never log the full URL because it includes credentials in the query string.
    void params;
    console.log('[sms:netgsm] TODO - provider not implemented. Hedef:', maskPhoneNumber(to));
    throw new Error('NetGSM SMS provider is not implemented');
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

/** Auto-confirmed or owner/staff confirmed appointment. */
export function appointmentConfirmedSMS(
  businessName: string,
  date: string,
  time: string,
  serviceName?: string,
  cancelUrl?: string,
): string {
  const svc = serviceName ? ` (${serviceName})` : '';
  // Misafirin uygulamasi yok; baglanti verildiyse "uygulamayi kullanin" yerine o gider.
  const cancelHint = cancelUrl ? `Iptal: ${cancelUrl}` : 'Iptal icin uygulamayi kullanin.';
  return `Randvy: ${businessName} randevunuz onaylandi.${svc} Tarih: ${date} ${time}. ${cancelHint}`;
}

/** New appointment waiting for manual approval - for businesses with auto-confirm OFF. */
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

export function businessOwnerCredentialsSMS(temporaryPassword: string): string {
  return `Randvy isletme hesabin hazir. Gecici sifren: ${temporaryPassword}. Ilk giriste sifreni degistirmen gerekiyor.`;
}

export async function sendWithProviderOrThrow(
  smsProvider: SmsProvider,
  to: string,
  message: string,
): Promise<void> {
  if (!to.trim()) {
    throw new Error('SMS icin telefon numarasi gerekli');
  }

  await smsProvider.sendSMS(to, message);
}

export async function sendSMSOrThrow(
  to: string,
  message: string,
  smsProvider: SmsProvider = provider,
): Promise<void> {
  await sendWithProviderOrThrow(smsProvider, to, message);
}

export async function sendSMS(
  to: string,
  message: string,
  smsProvider: SmsProvider = provider,
): Promise<void> {
  if (!to.trim()) {
    console.warn('[sms] Telefon numarasi yok, atlaniyor');
    return;
  }

  try {
    await sendSMSOrThrow(to, message, smsProvider);
  } catch (err) {
    console.error('[sms] Gonderim hatasi:', err);
  }
}
