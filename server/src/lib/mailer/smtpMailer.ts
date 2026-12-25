import nodemailer, { type Transporter } from 'nodemailer';
import { env } from '../../config/env';
import type { MailerProvider, SendMailOptions } from './mailer.types';

/**
 * Sends through any mailbox's SMTP server, e.g. a Gmail account with an App Password
 * (SMTP_HOST=smtp.gmail.com). No business domain to verify: mail goes out from that mailbox.
 */
export class SmtpMailer implements MailerProvider {
  private transporter: Transporter;

  constructor() {
    if (!env.SMTP_USER || !env.SMTP_PASS) {
      throw new Error('SMTP_USER and SMTP_PASS are required when MAILER_PROVIDER=smtp');
    }
    // One transporter for the whole server, reused for every email.
    this.transporter = nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: env.SMTP_PORT === 465,
      auth: { user: env.SMTP_USER, pass: env.SMTP_PASS },
    });
  }

  async send(options: SendMailOptions): Promise<void> {
    await this.transporter.sendMail({
      // Gmail sends only as the signed-in mailbox, so the sender defaults to it.
      from: env.MAIL_FROM_SMTP ?? env.SMTP_USER,
      to: options.to,
      subject: options.subject,
      html: options.html,
      text: options.text,
    });
  }
}
