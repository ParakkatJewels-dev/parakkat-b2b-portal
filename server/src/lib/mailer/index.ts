import { env } from '../../config/env';
import { ConsoleMailer } from './consoleMailer';
import { ResendMailer } from './resendMailer';
import { SmtpMailer } from './smtpMailer';
import type { MailerProvider } from './mailer.types';

export type { MailerProvider, SendMailOptions } from './mailer.types';

let instance: MailerProvider | undefined;

export function getMailer(): MailerProvider {
  if (!instance) {
    instance =
      env.MAILER_PROVIDER === 'resend'
        ? new ResendMailer()
        : env.MAILER_PROVIDER === 'smtp'
          ? new SmtpMailer()
          : new ConsoleMailer();
  }
  return instance;
}
