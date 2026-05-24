const baseStyles = `
  body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; margin: 0; padding: 0; background: #f1f5f9; }
  .wrapper { max-width: 560px; margin: 0 auto; padding: 24px 16px; }
  .card { background: #ffffff; border-radius: 12px; padding: 32px 28px; box-shadow: 0 1px 3px rgba(0,0,0,0.08); }
  h1 { color: #0f172a; font-size: 22px; margin: 0 0 16px; }
  p { color: #475569; line-height: 1.6; margin: 0 0 12px; }
  .btn { display: inline-block; background: #2563eb; color: #ffffff !important; text-decoration: none; padding: 12px 28px; border-radius: 8px; font-weight: 600; margin: 16px 0; }
  .muted { color: #94a3b8; font-size: 13px; }
  table { width: 100%; border-collapse: collapse; margin: 16px 0; }
  td { padding: 10px 0; border-bottom: 1px solid #e2e8f0; color: #334155; }
  td:first-child { color: #64748b; width: 40%; }
  .footer { text-align: center; margin-top: 24px; font-size: 12px; color: #94a3b8; }
`;

function layout(title: string, content: string): string {
  return `<!DOCTYPE html>
<html lang="tr">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>${baseStyles}</style></head>
<body>
  <div class="wrapper">
    <div class="card">
      <h1>${title}</h1>
      ${content}
    </div>
    <p class="footer">© Appointly — Randevu marketplace</p>
  </div>
</body>
</html>`;
}

export function welcomeEmail(firstName: string, verificationLink: string): { subject: string; html: string } {
  return {
    subject: "Appointly'ye Hoş Geldiniz!",
    html: layout(
      "Appointly'ye Hoş Geldiniz!",
      `<p>Merhaba <strong>${firstName}</strong>,</p>
       <p>Hesabınızı aktifleştirmek için e-posta adresinizi doğrulayın.</p>
       <a href="${verificationLink}" class="btn">E-postamı Doğrula</a>
       <p class="muted">Buton çalışmıyorsa bu bağlantıyı tarayıcınıza yapıştırın:<br>${verificationLink}</p>`,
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
): { subject: string; html: string; icsAttachment?: { filename: string; content: string } } {
  return {
    subject: 'Randevunuz Onaylandı',
    html: layout(
      'Randevunuz Onaylandı',
      `<p>Merhaba <strong>${customerName}</strong>,</p>
       <p><strong>${businessName}</strong> işletmesindeki randevunuz onaylandı.</p>
       <table>
         <tr><td>İşletme</td><td>${businessName}</td></tr>
         <tr><td>Hizmet</td><td>${serviceName}</td></tr>
         <tr><td>Personel</td><td>${staffName}</td></tr>
         <tr><td>Tarih</td><td>${appointmentDate}</td></tr>
         <tr><td>Saat</td><td>${appointmentTime}</td></tr>
       </table>
       <p>Takviminize eklemek için ekteki .ics dosyasını kullanabilirsiniz.</p>`,
    ),
    icsAttachment: {
      filename: 'randevu.ics',
      content: icsContent,
    },
  };
}

export function appointmentReminderEmail(
  customerName: string,
  businessName: string,
  appointmentDate: string,
  appointmentTime: string,
  businessPhone: string,
): { subject: string; html: string } {
  return {
    subject: 'Yarın Randevunuz Var!',
    html: layout(
      'Yarın Randevunuz Var!',
      `<p>Merhaba <strong>${customerName}</strong>,</p>
       <p><strong>${businessName}</strong> işletmesinde yarın randevunuz bulunuyor.</p>
       <table>
         <tr><td>Tarih</td><td>${appointmentDate}</td></tr>
         <tr><td>Saat</td><td>${appointmentTime}</td></tr>
         <tr><td>Telefon</td><td>${businessPhone}</td></tr>
       </table>
       <p class="muted">İptal veya değişiklik için uygulamayı kullanın.</p>`,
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
    subject: 'Randevu İptal Edildi',
    html: layout(
      'Randevu İptal Edildi',
      `<p>Merhaba <strong>${recipientName}</strong>,</p>
       <p><strong>${businessName}</strong> işletmesindeki <strong>${appointmentDate}</strong> tarihli randevunuz iptal edildi.</p>
       <p><strong>Sebep:</strong> ${reason}</p>`,
    ),
  };
}

export function passwordResetEmail(
  firstName: string,
  resetLink: string,
): { subject: string; html: string } {
  return {
    subject: 'Şifre Sıfırlama',
    html: layout(
      'Şifre Sıfırlama',
      `<p>Merhaba <strong>${firstName}</strong>,</p>
       <p>Şifre sıfırlama talebinde bulundunuz. Aşağıdaki bağlantı <strong>1 saat</strong> geçerlidir.</p>
       <a href="${resetLink}" class="btn">Şifremi Sıfırla</a>
       <p class="muted">Bu talebi siz yapmadıysanız bu e-postayı yok sayın.</p>
       <p class="muted">${resetLink}</p>`,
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
PRODID:-//Appointly//TR
BEGIN:VEVENT
UID:${params.uid}
DTSTAMP:${format(new Date())}
DTSTART:${format(params.start)}
DTEND:${format(params.end)}
SUMMARY:${params.summary}
DESCRIPTION:${params.description}
LOCATION:${params.location}
END:VEVENT
END:VCALENDAR`;
}
