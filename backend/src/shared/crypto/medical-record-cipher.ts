import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { env } from '../../config/env';
import { AppError, ErrorCodes } from '../errors/AppError';

/**
 * Cifra do prontuário (RF-015 / RNF-009): AES-256-GCM.
 *
 * Formato gravado em `MedicalRecord.content`: `v1:<iv>:<tag>:<cifrado>` (base64).
 * O AAD amarra o texto ao tenant e ao vínculo: copiar o conteúdo cifrado para o
 * registro de outro paciente faz a decifragem falhar em vez de vazar o texto.
 */
const VERSION = 'v1';
const IV_BYTES = 12;
const DEV_KEY_SEED = 'psiapp-chave-de-desenvolvimento-do-prontuario';

let cachedKey: Buffer | undefined;

function key(): Buffer {
  if (cachedKey) return cachedKey;
  if (env.MEDICAL_RECORD_KEY) {
    const decoded = Buffer.from(env.MEDICAL_RECORD_KEY, 'base64');
    if (decoded.length !== 32) {
      throw new Error('MEDICAL_RECORD_KEY precisa ter 32 bytes em base64.');
    }
    cachedKey = decoded;
  } else {
    // Só fora de produção (env.ts recusa a falta da chave em produção).
    cachedKey = createHash('sha256').update(DEV_KEY_SEED).digest();
  }
  return cachedKey;
}

export interface CipherContext {
  tenantId: string;
  bondId: string;
}

const aad = (ctx: CipherContext) => Buffer.from(`${ctx.tenantId}:${ctx.bondId}`, 'utf8');

export function encryptRecord(plain: string, ctx: CipherContext): string {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv('aes-256-gcm', key(), iv);
  cipher.setAAD(aad(ctx));
  const data = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [VERSION, iv.toString('base64'), tag.toString('base64'), data.toString('base64')].join(':');
}

export function decryptRecord(stored: string, ctx: CipherContext): string {
  const parts = stored.split(':');
  if (parts.length !== 4 || parts[0] !== VERSION) throw unreadable();
  try {
    const [, iv, tag, data] = parts;
    const decipher = createDecipheriv('aes-256-gcm', key(), Buffer.from(iv, 'base64'));
    decipher.setAAD(aad(ctx));
    decipher.setAuthTag(Buffer.from(tag, 'base64'));
    return Buffer.concat([decipher.update(Buffer.from(data, 'base64')), decipher.final()]).toString('utf8');
  } catch {
    throw unreadable();
  }
}

function unreadable() {
  return new AppError(500, 'Não foi possível ler um registro do prontuário.', {
    code: ErrorCodes.PRONTUARIO_ILEGIVEL,
  });
}
