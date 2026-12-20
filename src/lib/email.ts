import nodemailer from 'nodemailer';

export async function sendTransactionalEmail(params: {
  to: string;
  subject: string;
  text: string;
  linkUrl?: string;
}): Promise<void> {
  const host = process.env.SMTP_HOST?.trim();
  const isDev = process.env.NODE_ENV !== 'production';

  if (isDev || !host) {
    console.log(`[EMAIL DEV LINK] To: ${params.to} | Subject: ${params.subject}`);
    if (params.linkUrl) {
      console.log(`[EMAIL DEV LINK] URL: ${params.linkUrl}`);
    } else {
      console.log(`[EMAIL DEV LINK] Body: ${params.text}`);
    }
    return;
  }

  const port = Number(process.env.SMTP_PORT || '587');
  const transporter = nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    auth:
      process.env.SMTP_USER && process.env.SMTP_PASS
        ? {
            user: process.env.SMTP_USER,
            pass: process.env.SMTP_PASS,
          }
        : undefined,
  });

  await transporter.sendMail({
    from: process.env.SMTP_FROM || 'no-reply@connectcivi.local',
    to: params.to,
    subject: params.subject,
    text: params.text,
  });
}
