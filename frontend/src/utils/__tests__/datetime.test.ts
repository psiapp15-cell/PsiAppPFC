import { describe, expect, it } from 'vitest';
import { shortDateTime, toClinicParts, todayInClinic, weekdayOf } from '../datetime';

describe('datas no fuso da clínica (America/Sao_Paulo)', () => {
  it('converte instante UTC para data e hora locais', () => {
    expect(toClinicParts('2026-12-15T12:00:00.000Z')).toEqual({ date: '2026-12-15', time: '09:00', weekday: 'Ter' });
  });

  it('hoje em São Paulo vira o dia certo mesmo após 21:00 (UTC já é amanhã)', () => {
    expect(todayInClinic(new Date('2026-12-16T01:00:00.000Z'))).toBe('2026-12-15');
  });

  it('dia da semana de uma data AAAA-MM-DD', () => {
    expect(weekdayOf('2026-12-13')).toBe('Dom');
    expect(weekdayOf('2026-12-19')).toBe('Sáb');
  });

  it('formato curto para listas', () => {
    expect(shortDateTime('2026-12-15T17:05:00.000Z')).toBe('15/12 14:05');
  });
});
