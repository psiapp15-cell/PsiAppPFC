import { describe, it, expect } from 'vitest';
import { resolveDemoPassword, strongPasswordProblem } from '../prisma/demo-password';

const STRONG = 'Orientacao-TCC-2026x';

describe('seed: senha das contas de demonstração', () => {
  it('produção sem ALLOW_DEMO_SEED → recusa', () => {
    expect(() => resolveDemoPassword({ NODE_ENV: 'production', DEMO_PASSWORD: STRONG })).toThrow(/recusado/);
  });

  it('produção sem DEMO_PASSWORD → recusa (sem senha padrão)', () => {
    expect(() => resolveDemoPassword({ NODE_ENV: 'production', ALLOW_DEMO_SEED: 'true' })).toThrow(/exige DEMO_PASSWORD/);
  });

  it.each(['123456', 'curta1A', 'semmaiuscula123', 'SEMMINUSCULA123', 'SemNumeroAqui!', 'Minha123456Senha', 'PsiApp2026Forte'])(
    'produção recusa senha fraca: %s',
    (DEMO_PASSWORD) => {
      expect(() =>
        resolveDemoPassword({ NODE_ENV: 'production', ALLOW_DEMO_SEED: 'true', DEMO_PASSWORD })
      ).toThrow(/fraca/);
    }
  );

  it('produção com tudo certo → usa a senha da variável', () => {
    expect(resolveDemoPassword({ NODE_ENV: 'production', ALLOW_DEMO_SEED: 'true', DEMO_PASSWORD: STRONG })).toEqual({
      password: STRONG,
      explicit: true,
    });
  });

  it('a mensagem de erro não repete a senha', () => {
    try {
      resolveDemoPassword({ NODE_ENV: 'production', ALLOW_DEMO_SEED: 'true', DEMO_PASSWORD: 'fracaSemNum' });
    } catch (e) {
      expect(String(e)).not.toContain('fracaSemNum');
    }
  });

  it('desenvolvimento sem variável mantém o padrão local', () => {
    expect(resolveDemoPassword({ NODE_ENV: 'development' })).toEqual({ password: '123456', explicit: false });
  });

  it('regra de força', () => {
    expect(strongPasswordProblem(STRONG)).toBeNull();
    expect(strongPasswordProblem('A1b'.repeat(25))).not.toBeNull();
  });
});
