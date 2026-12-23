import type { UserRole } from '../types';

/** Primeira tela de cada perfil depois do login. */
export function homeFor(role: UserRole): string {
  if (role === 'psychologist') return '/psychologist/dashboard';
  return role === 'clinic' ? '/clinic/team' : '/patient/dashboard';
}
