/**
 * Senha das contas de demonstração do seed (etapa 6).
 *
 * - Desenvolvimento: DEMO_PASSWORD, ou "123456" se não definida (só local).
 * - Produção: exige ALLOW_DEMO_SEED=true E uma DEMO_PASSWORD forte (12 a 72
 *   caracteres, maiúscula, minúscula e número). Sem padrão: nunca "123456".
 *
 * A senha nunca é impressa no console quando vem da variável de ambiente.
 */
export const DEV_DEFAULT_DEMO_PASSWORD = '123456';

export interface DemoPassword {
  password: string;
  /** true = veio de DEMO_PASSWORD (o seed também atualiza contas demo existentes). */
  explicit: boolean;
}

export function strongPasswordProblem(value: string): string | null {
  if (value.length < 12) return 'ter ao menos 12 caracteres';
  if (value.length > 72) return 'ter no máximo 72 caracteres';
  if (!/[a-z]/.test(value)) return 'ter letra minúscula';
  if (!/[A-Z]/.test(value)) return 'ter letra maiúscula';
  if (!/\d/.test(value)) return 'ter número';
  if (/123456|senha|password|psiapp/i.test(value)) return 'não conter sequências óbvias (123456, senha, psiapp)';
  return null;
}

export function resolveDemoPassword(env: Record<string, string | undefined>): DemoPassword {
  const provided = env.DEMO_PASSWORD?.trim() ? env.DEMO_PASSWORD : undefined;

  if (env.NODE_ENV === 'production') {
    if (env.ALLOW_DEMO_SEED !== 'true') {
      throw new Error(
        'Seed de demonstração recusado em produção. Para criar as contas de apresentação, ' +
          'defina ALLOW_DEMO_SEED=true e uma DEMO_PASSWORD forte (só nesta execução).'
      );
    }
    if (!provided) throw new Error('Em produção o seed exige DEMO_PASSWORD (não existe senha padrão).');
  }

  if (!provided) return { password: DEV_DEFAULT_DEMO_PASSWORD, explicit: false };

  const problem = strongPasswordProblem(provided);
  if (problem) throw new Error(`DEMO_PASSWORD fraca: precisa ${problem}.`);
  return { password: provided, explicit: true };
}
