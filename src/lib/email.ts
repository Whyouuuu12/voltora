export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
  html?: string;
}

export function isEmailConfigured(): boolean {
  return Boolean(process.env.SMTP_HOST && process.env.SMTP_FROM);
}

/**
 * Sends transactional email over SMTP when configured. Without SMTP the message
 * is written to the server log so development flows stay observable. Delivery
 * failures are logged and never break the calling business transaction.
 */
export async function sendEmail(message: EmailMessage): Promise<{ delivered: boolean; skipped?: boolean }> {
  const from = process.env.SMTP_FROM ?? "Voltora <no-reply@voltora.example>";
  if (!isEmailConfigured()) {
    console.info(`[email:console] to=${message.to} subject=${JSON.stringify(message.subject)}\n${message.text}`);
    return { delivered: false, skipped: true };
  }
  try {
    const nodemailer = await import("nodemailer");
    const transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT ?? 587),
      secure: Number(process.env.SMTP_PORT ?? 587) === 465,
      auth:
        process.env.SMTP_USER && process.env.SMTP_PASS
          ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }
          : undefined,
    });
    await transporter.sendMail({
      from,
      to: message.to,
      subject: message.subject,
      text: message.text,
      html: message.html,
    });
    return { delivered: true };
  } catch (error) {
    console.error("[email] delivery failed", error);
    return { delivered: false };
  }
}
