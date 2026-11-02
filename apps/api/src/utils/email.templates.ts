/**
 * Randvy kurumsal e-posta şablonları.
 *
 * Tasarım: marka (emerald #0c8a5c + Plus-Jakarta-benzeri sistem fontu),
 * üstte Randvy logosu (yeşil rozet + ✓ + "randvy" wordmark), beyaz kart,
 * kurumsal footer. Tüm stiller INLINE + tablo tabanlı — Gmail/Apple Mail/
 * Outlook dahil e-posta istemcilerinde tutarlı görünür (harici CSS/asset yok).
 */

const BRAND = {
  green: '#0c8a5c',
  greenDark: '#0a6b49',
  ink: '#15211d',
  inkMid: '#46544e',
  inkDim: '#717f79',
  faint: '#9aa5a0',
  line: '#e7ece9',
  rowLine: '#eef2f0',
  pageBg: '#eef2f0',
};

const YEAR = new Date().getFullYear();

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function safeSubject(value: string): string {
  return value.replace(/[\r\n]+/g, ' ').trim();
}

function escapeIcs(value: string): string {
  return value
    .replaceAll('\\', '\\\\')
    .replaceAll(/\r?\n/g, '\\n')
    .replaceAll(',', '\\,')
    .replaceAll(';', '\\;');
}

/** Marka logosu (yeşil rozet + R + randvy) — header ve footer'da kullanılır. */
function logoMark(size: 'lg' | 'sm'): string {
  const badge = size === 'lg' ? 34 : 22;
  const font = size === 'lg' ? 20 : 15;
  const mark = size === 'lg' ? 18 : 12;
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:0 auto;"><tr>
    <td style="background:${BRAND.green};border-radius:${Math.round(badge / 4)}px;width:${badge}px;height:${badge}px;text-align:center;vertical-align:middle;">
      <span style="color:#ffffff;font-size:${mark}px;font-weight:800;line-height:${badge}px;">R</span>
    </td>
    <td style="padding-left:9px;font-size:${font}px;font-weight:800;letter-spacing:-0.3px;vertical-align:middle;">
      <span style="color:${BRAND.ink};">rand</span><span style="color:${BRAND.green};">vy</span>
    </td>
  </tr></table>`;
}

/** Kurumsal e-posta iskeleti (header logo + beyaz kart + footer). */
function shell(title: string, bodyHtml: string): string {
  return `<!DOCTYPE html>
<html lang="tr"><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light only">
<title>${escapeHtml(title)}</title>
</head>
<body style="margin:0;padding:0;background:${BRAND.pageBg};-webkit-font-smoothing:antialiased;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${BRAND.pageBg};">
    <tr><td align="center" style="padding:28px 12px;">
      <table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;width:100%;">

        <!-- Logo -->
        <tr><td align="center" style="padding:4px 0 22px;">${logoMark('lg')}</td></tr>

        <!-- Kart -->
        <tr><td style="background:#ffffff;border-radius:16px;padding:36px 32px;box-shadow:0 4px 20px -6px rgba(8,40,28,0.12);">
          <h1 style="margin:0 0 18px;color:${BRAND.ink};font-size:22px;font-weight:800;letter-spacing:-0.3px;line-height:1.25;">${escapeHtml(title)}</h1>
          ${bodyHtml}
        </td></tr>

        <!-- Footer -->
        <tr><td align="center" style="padding:26px 8px 8px;">
          <p style="margin:0 0 6px;font-size:13px;color:${BRAND.inkMid};">
            <span style="font-weight:800;color:${BRAND.ink};">rand</span><span style="font-weight:800;color:${BRAND.green};">vy</span>
            &nbsp;&middot;&nbsp; Online randevu platformu
          </p>
          <p style="margin:0;font-size:12px;color:${BRAND.inkDim};line-height:1.5;">Saç, güzellik, masaj ve daha fazlası için randevunu saniyeler içinde al.</p>
          <p style="margin:10px 0 0;font-size:12px;color:${BRAND.faint};">
            <a href="https://randvy.com" style="color:${BRAND.green};text-decoration:none;font-weight:600;">randvy.com</a>
            &nbsp;&middot;&nbsp; &copy; ${YEAR} Randvy. Tüm hakları saklıdır.
          </p>
        </td></tr>

      </table>
    </td></tr>
  </table>
</body></html>`;
}

/** Bulletproof (inline) marka butonu. */
function button(href: string, label: string): string {
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:22px 0;"><tr>
    <td style="background:${BRAND.green};border-radius:10px;">
      <a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:13px 32px;color:#ffffff;font-size:15px;font-weight:700;text-decoration:none;border-radius:10px;">${escapeHtml(label)}</a>
    </td></tr></table>`;
}

/** Detay satırları (randevu özetleri için). rows = [['Etiket','Değer'], ...] */
function detailRows(rows: [string, string][]): string {
  const body = rows
    .map(
      ([k, v], i) => `<tr>
      <td style="padding:11px 16px;font-size:13px;color:${BRAND.inkDim};width:38%;${i > 0 ? `border-top:1px solid ${BRAND.rowLine};` : ''}">${escapeHtml(k)}</td>
      <td style="padding:11px 16px;font-size:14px;color:${BRAND.ink};font-weight:600;${i > 0 ? `border-top:1px solid ${BRAND.rowLine};` : ''}">${escapeHtml(v)}</td>
    </tr>`,
    )
    .join('');
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:18px 0;border:1px solid ${BRAND.line};border-radius:12px;border-collapse:separate;overflow:hidden;">${body}</table>`;
}

const p = (html: string): string =>
  `<p style="margin:0 0 13px;color:${BRAND.inkMid};font-size:15px;line-height:1.6;">${html}</p>`;
const muted = (html: string): string =>
  `<p style="margin:10px 0 0;color:${BRAND.faint};font-size:13px;line-height:1.5;word-break:break-all;">${html}</p>`;
const strong = (s: string): string => `<strong style="color:${BRAND.ink};">${escapeHtml(s)}</strong>`;

// ─── Şablonlar ────────────────────────────────────────────────────────────────

/** Büyük, kolay okunur 6 haneli doğrulama kodu kutusu (bulletproof/inline). */
function codeBox(code: string): string {
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="margin:22px 0;"><tr>
    <td align="center" style="background:#f2f7f4;border:1px solid ${BRAND.line};border-radius:12px;padding:18px 24px;">
      <div style="font-size:12px;font-weight:600;letter-spacing:0.5px;color:${BRAND.inkDim};text-transform:uppercase;margin-bottom:8px;">Doğrulama Kodun</div>
      <div style="font-size:34px;font-weight:800;letter-spacing:10px;text-indent:10px;color:${BRAND.ink};font-family:'SF Mono',SFMono-Regular,ui-monospace,Consolas,Menlo,monospace;">${escapeHtml(code)}</div>
    </td></tr></table>`;
}

export function welcomeEmail(
  firstName: string,
  verificationLink: string,
  code: string,
): { subject: string; html: string } {
  return {
    subject: "Randvy'ye hoş geldin — e-postanı doğrula",
    html: shell(
      "Randvy'ye hoş geldin",
      `${p(`Merhaba ${strong(firstName)},`)}
       ${p('Hesabını aktifleştirmek için aşağıdaki 6 haneli kodu uygulamaya/siteye gir — ya da butona tıklayarak otomatik doğrula.')}
       ${codeBox(code)}
       ${button(verificationLink, 'E-postamı Doğrula')}
       ${muted(`Buton çalışmıyorsa bu bağlantıyı tarayıcına yapıştır:<br>${escapeHtml(verificationLink)}`)}`,
    ),
  };
}

export function guestAppointmentOtpEmail(
  firstName: string,
  businessName: string,
  code: string,
): { subject: string; html: string } {
  return {
    subject: `${escapeHtml(businessName)} — Randevu Doğrulama Kodun: ${code}`,
    html: shell(
      'Randevunu Doğrula',
      `${p(`Merhaba ${strong(firstName)},`)}
       ${p(`${strong(businessName)} için randevunu tamamlamak üzere aşağıdaki 6 haneli doğrulama kodunu ekrana gir:`)}
       ${codeBox(code)}
       ${p('Bu kodu randevu onay ekranına girerek randevunuzu hemen tamamlayabilirsiniz.')}
       ${muted('Bu randevu talebini siz başlatmadıysanız bu e-postayı dikkate almayınız.')}`,
    ),
  };
}

export function passwordResetEmail(firstName: string, resetLink: string): { subject: string; html: string } {
  return {
    subject: 'Şifre sıfırlama isteği',
    html: shell(
      'Şifreni sıfırla',
      `${p(`Merhaba ${strong(firstName)},`)}
       ${p(`Şifre sıfırlama talebinde bulundun. Aşağıdaki bağlantı ${strong('1 saat')} geçerlidir.`)}
       ${button(resetLink, 'Şifremi Sıfırla')}
       ${p('Bu talebi sen yapmadıysan bu e-postayı görmezden gelebilirsin; şifren değişmez.')}
       ${muted(escapeHtml(resetLink))}`,
    ),
  };
}

export function emailChangeCodeEmail(firstName: string, code: string): { subject: string; html: string } {
  return {
    subject: 'E-posta değişikliği doğrulama kodu',
    html: shell(
      'E-posta değişikliğini doğrula',
      `${p(`Merhaba ${strong(firstName)},`)}
       ${p(`Randvy hesabının giriş e-postasını bu adrese taşımak için aşağıdaki ${strong('6 haneli kodu')} uygulamaya/siteye gir.`)}
       ${codeBox(code)}
       ${p('Bu isteği sen yapmadıysan bu e-postayı yok sayabilirsin; hesabındaki e-posta değişmez.')}`,
    ),
  };
}

export function emailChangedSecurityEmail(firstName: string, newEmail: string): { subject: string; html: string } {
  return {
    subject: 'Randvy e-posta adresiniz değiştirildi',
    html: shell(
      'E-posta adresin değiştirildi',
      `${p(`Merhaba ${strong(firstName)},`)}
       ${p(`Randvy hesabının giriş e-postası ${strong(newEmail)} olarak değiştirildi.`)}
       ${p('Bu işlemi sen yaptıysan ek bir işlem gerekmez. Sen yapmadıysan hemen şifreni sıfırla ve destek ekibimizle iletişime geç.')}`,
    ),
  };
}

export function appointmentConfirmedEmail(
  customerName: string,
  businessName: string,
  serviceName: string,
  staffName: string,
  appointmentDate: string,
  appointmentTime: string,
  icsContent: string,
  cancelUrl?: string,
): { subject: string; html: string; icsAttachment?: { filename: string; content: string } } {
  return {
    subject: safeSubject(`Randevun onaylandı — ${businessName}`),
    html: shell(
      'Randevun onaylandı',
      `${p(`Merhaba ${strong(customerName)},`)}
       ${p(`${strong(businessName)} işletmesindeki randevun onaylandı. Görüşmek üzere!`)}
       ${detailRows([
         ['İşletme', businessName],
         ['Hizmet', serviceName],
         ['Personel', staffName],
         ['Tarih', appointmentDate],
         ['Saat', appointmentTime],
       ])}
       ${muted('Takvimine eklemek için ekteki .ics dosyasını kullanabilirsin.')}
       ${cancelUrl
         ? `${button(cancelUrl, 'Randevuyu iptal et')}
            ${muted('İptal, randevu saatinden en az 2 saat önce yapılabilir.')}`
         : ''}`,
    ),
    icsAttachment: { filename: 'randevu.ics', content: icsContent },
  };
}

export function appointmentReminderEmail(
  customerName: string,
  businessName: string,
  appointmentDate: string,
  appointmentTime: string,
  businessPhone: string,
  serviceName?: string,
): { subject: string; html: string } {
  const rows: [string, string][] = [];
  if (serviceName) rows.push(['Hizmet', serviceName]);
  rows.push(['Tarih', appointmentDate]);
  rows.push(['Saat', appointmentTime]);
  if (businessPhone) rows.push(['İşletme İletişim', businessPhone]);

  return {
    subject: safeSubject(`Randevu Hatırlatması — ${businessName}`),
    html: shell(
      'Randevunu Hatırlatırız',
      `${p(`Merhaba ${strong(customerName)},`)}
       ${p(`${strong(businessName)} işletmesindeki randevun yaklaşıyor!`)}
       ${detailRows(rows)}
       ${muted('Randevunuza zamanında gelmenizi rica ederiz.')}`,
    ),
  };
}

export function appointmentCancelledEmail(
  recipientName: string,
  businessName: string,
  appointmentDate: string,
  reason: string,
): { subject: string; html: string } {
  return {
    subject: 'Randevun iptal edildi',
    html: shell(
      'Randevun iptal edildi',
      `${p(`Merhaba ${strong(recipientName)},`)}
       ${p(`${strong(businessName)} işletmesindeki ${strong(appointmentDate)} tarihli randevun iptal edildi.`)}
       ${p(`${strong('Sebep:')} ${escapeHtml(reason)}`)}
       ${muted('Yeni bir randevu oluşturmak için Randvy uygulamasını kullanabilirsin.')}`,
    ),
  };
}

export function subscriptionExpiringEmail(
  firstName: string,
  businessName: string,
  endDate: string,
): { subject: string; html: string } {
  return {
    subject: safeSubject(`Aboneliğin ${endDate} tarihinde sona eriyor`),
    html: shell(
      'Aboneliğin sona eriyor',
      `${p(`Merhaba ${strong(firstName)},`)}
       ${p(`${strong(businessName)} işletmenin Randvy aboneliği ${strong(endDate)} tarihinde sona erecek.`)}
       ${button('https://randvy.com/business-panel/subscription', 'Aboneliği Yenile')}
       ${p('Abonelik yenilenmezse işletmen aramada görünmez hale gelir ve yeni randevu alamazsın. Birkaç dakikada panelden yenileyebilirsin.')}`,
    ),
  };
}

export function buildIcsEvent(params: {
  uid: string;
  summary: string;
  description: string;
  location: string;
  start: Date;
  end: Date;
}): string {
  const format = (d: Date) =>
    d.toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';

  return `BEGIN:VCALENDAR
VERSION:2.0
PRODID:-//Randvy//TR
BEGIN:VEVENT
UID:${escapeIcs(params.uid)}
DTSTAMP:${format(new Date())}
DTSTART:${format(params.start)}
DTEND:${format(params.end)}
SUMMARY:${escapeIcs(params.summary)}
DESCRIPTION:${escapeIcs(params.description)}
LOCATION:${escapeIcs(params.location)}
END:VEVENT
END:VCALENDAR`;
}
