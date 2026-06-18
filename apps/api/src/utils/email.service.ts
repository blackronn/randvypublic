import nodemailer, { type Transporter } from 'nodemailer';

let transporter: Transporter | null = null;
let etherealAccount: { user: string; pass: string } | null = null;

async function getTransporter(): Promise<Transporter> {
  if (transporter) return transporter;

  const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS } = process.env;

  if (SMTP_HOST && SMTP_USER && SMTP_PASS) {
    transporter = nodemailer.createTransport({
      host: SMTP_HOST,
      port: Number(SMTP_PORT) || 587,
      secure: Number(SMTP_PORT) === 465,
      auth: { user: SMTP_USER, pass: SMTP_PASS },
    });
    console.log('[email] SMTP transporter hazır:', SMTP_HOST);
    return transporter;
  }

  if (!etherealAccount) {
    const testAccount = await nodemailer.createTestAccount();
    etherealAccount = { user: testAccount.user, pass: testAccount.pass };
    console.log('[email] Ethereal test hesabı oluşturuldu:', testAccount.user);
  }

  transporter = nodemailer.createTransport({
    host: 'smtp.ethereal.email',
    port: 587,
    secure: false,
    auth: etherealAccount,
  });

  return transporter;
}

export interface SendEmailOptions {
  to: string;
  subject: string;
  html: string;
  attachments?: { filename: string; content: string }[];
}

export async function sendEmail(options: SendEmailOptions): Promise<void> {
  console.log('[email] Gönderiliyor:', { to: options.to, subject: options.subject });

  // 1) Resend HTTP API — PaaS (Railway) giden SMTP portlarını engellediği için HTTPS (443) ile gönder.
  const RESEND_API_KEY = process.env.RESEND_API_KEY;
  if (RESEND_API_KEY) {
    try {
      const from =
        process.env.RESEND_FROM ?? process.env.SMTP_FROM ?? 'Randvy <onboarding@resend.dev>';
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${RESEND_API_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from,
          to: [options.to],
          subject: options.subject,
          html: options.html,
          ...(options.attachments?.length
            ? {
                attachments: options.attachments.map((a) => ({
                  filename: a.filename,
                  content: a.content,
                })),
              }
            : {}),
        }),
      });
      if (!res.ok) {
        console.error('[email] Resend HATA:', res.status, await res.text());
      } else {
        const data = (await res.json().catch(() => ({}))) as { id?: string };
        console.log('[email] Resend gönderildi:', { to: options.to, id: data?.id });
      }
    } catch (err) {
      console.error('[email] Resend HATA:', err);
    }
    return;
  }

  // 2) SMTP / Ethereal (lokal geliştirme)
  try {
    const transport = await getTransporter();
    const from = process.env.SMTP_FROM ?? 'Randvy <noreply@randvy.local>';

    const info = await transport.sendMail({
      from,
      to: options.to,
      subject: options.subject,
      html: options.html,
      attachments: options.attachments?.map((a) => ({
        filename: a.filename,
        content: a.content,
      })),
    });

    const preview = nodemailer.getTestMessageUrl(info);
    if (preview) {
      console.log('[email] Ethereal önizleme:', preview);
    } else {
      console.log('[email] Gönderildi:', { to: options.to, subject: options.subject, messageId: info.messageId });
    }
  } catch (err) {
    console.error('[email] HATA:', err);
  }
}

export * from './email.templates.js';
