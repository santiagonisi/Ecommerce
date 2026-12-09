import "server-only";
import nodemailer, { type Transporter } from "nodemailer";

type EmailMessage = {
  to: string;
  subject: string;
  text: string;
  actionUrl: string;
  actionLabel: string;
};

let transporter: Transporter | undefined;

function getTransporter(): Transporter {
  if (transporter) {
    return transporter;
  }

  const host = process.env.SMTP_HOST;
  const port = Number(process.env.SMTP_PORT);
  const from = process.env.EMAIL_FROM;

  if (!host || !Number.isInteger(port) || port < 1 || port > 65535 || !from) {
    throw new Error("SMTP_HOST, SMTP_PORT y EMAIL_FROM deben estar configurados");
  }

  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASSWORD;

  if (Boolean(user) !== Boolean(pass)) {
    throw new Error("SMTP_USER y SMTP_PASSWORD deben configurarse juntos");
  }

  transporter = nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    ...(user && pass ? { auth: { user, pass } } : {}),
  });

  return transporter;
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => {
    const entities: Record<string, string> = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    };
    return entities[character];
  });
}

export async function sendActionEmail(message: EmailMessage): Promise<void> {
  const actionUrl = escapeHtml(message.actionUrl);
  const actionLabel = escapeHtml(message.actionLabel);

  await getTransporter().sendMail({
    from: process.env.EMAIL_FROM,
    to: message.to,
    subject: message.subject,
    text: `${message.text}\n\n${message.actionLabel}: ${message.actionUrl}`,
    html: `<p>${escapeHtml(message.text)}</p><p><a href="${actionUrl}">${actionLabel}</a></p>`,
  });
}
