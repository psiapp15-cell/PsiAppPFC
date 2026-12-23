import { env } from '../../config/env';

export interface Mail {
  to: string;
  subject: string;
  /** Texto puro. Nunca incluir dado clínico: e-mail não é canal seguro. */
  text: string;
}

/** Endereço do site usado nos links dos e-mails, sem barra no fim. */
export function appUrl(): string {
  const base = env.APP_URL ?? env.RENDER_EXTERNAL_URL ?? env.CORS_ORIGIN.split(',')[0].trim();
  return base.replace(/\/+$/, '');
}

export function mailConfigured(): boolean {
  return Boolean(env.RESEND_API_KEY);
}

/**
 * Envia pela API HTTP do Resend. Nunca lança: falha de e-mail não pode derrubar
 * a operação que o originou. Devolve true só quando o provedor aceitou a mensagem.
 */
export async function sendMail(mail: Mail): Promise<boolean> {
  if (!env.RESEND_API_KEY) {
    // O texto tem links de uso único: só aparece no console em desenvolvimento.
    if (env.NODE_ENV === 'development') console.log(`[e-mail] ${mail.subject}\n${mail.text}`);
    else if (env.NODE_ENV === 'production') console.warn('[e-mail] RESEND_API_KEY ausente: mensagem não enviada.');
    return false;
  }
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: env.MAIL_FROM, to: [mail.to], subject: mail.subject, text: mail.text }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) console.error(`[e-mail] provedor respondeu ${res.status}.`);
    return res.ok;
  } catch (e) {
    console.error('[e-mail] falha no envio:', e instanceof Error ? e.message : e);
    return false;
  }
}
