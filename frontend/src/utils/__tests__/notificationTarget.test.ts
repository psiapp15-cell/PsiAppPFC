import { describe, expect, it } from 'vitest';
import { notificationTarget } from '../notificationTarget';

describe('clique na notificação abre a tela certa', () => {
  it.each([
    ['request', 'psychologist', '/psychologist/requests'],
    ['cancel', 'psychologist', '/psychologist/schedule'],
    ['message', 'psychologist', '/psychologist/messages'],
    ['confirm', 'patient', '/patient/appointments/confirmadas'],
    ['reschedule', 'patient', '/patient/appointments/confirmadas'],
    ['reject', 'patient', '/patient/appointments/encerradas'],
    ['expire', 'patient', '/patient/appointments/encerradas'],
    ['message', 'patient', '/patient/messages'],
  ] as const)('%s (%s) → %s', (kind, audience, path) => {
    expect(notificationTarget(kind, audience)).toBe(path);
  });

  it('aviso do sistema não navega', () => {
    expect(notificationTarget('system', 'patient')).toBeNull();
    expect(notificationTarget('system', 'psychologist')).toBeNull();
  });
});
