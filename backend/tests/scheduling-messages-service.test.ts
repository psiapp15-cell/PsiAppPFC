import { describe, it, expect } from 'vitest';
import { prisma } from '../src/shared/prisma/prismaClient';
import type { PrismaMock } from './helpers/prisma-mock';
import { createAvailability, removeAvailability } from '../src/modules/scheduling/service';
import { sendMessage } from '../src/modules/messages/service';

const db = prisma as unknown as PrismaMock;
const NOW = new Date('2026-12-01T12:00:00.000Z');
const future = { date: new Date('2026-12-10T00:00:00.000Z'), time: '09:00', modality: 'ONLINE' as const };

describe('disponibilidade: cadastro', () => {
  it('psicólogo cadastra para si (dono vem do token)', async () => {
    db.psychologistProfile.findFirst.mockResolvedValue({ id: 'psy1' });
    db.availability.findFirst.mockResolvedValue(null);
    db.availability.create.mockResolvedValue({ id: 'av1' });

    await createAvailability('t1', 'u_psy', 'PSYCHOLOGIST', future, NOW);

    expect(db.availability.create.mock.calls[0][0].data.psychologistId).toBe('psy1');
  });

  it('psicólogo tentando cadastrar para outro → 403', async () => {
    db.psychologistProfile.findFirst.mockResolvedValue({ id: 'psy1' });
    await expect(
      createAvailability('t1', 'u_psy', 'PSYCHOLOGIST', { ...future, psychologistId: 'psy2' }, NOW)
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it('horário no passado → 422', async () => {
    db.psychologistProfile.findFirst.mockResolvedValue({ id: 'psy1' });
    await expect(
      createAvailability('t1', 'u_psy', 'PSYCHOLOGIST', { ...future, date: new Date('2026-11-20') }, NOW)
    ).rejects.toMatchObject({ statusCode: 422 });
  });

  it('horário duplicado → 409', async () => {
    db.psychologistProfile.findFirst.mockResolvedValue({ id: 'psy1' });
    db.availability.findFirst.mockResolvedValue({ id: 'existing' });
    await expect(
      createAvailability('t1', 'u_psy', 'PSYCHOLOGIST', future, NOW)
    ).rejects.toMatchObject({ statusCode: 409 });
  });

  it('administrador precisa indicar um psicólogo do tenant', async () => {
    await expect(createAvailability('t1', 'u_adm', 'ADMIN', future, NOW)).rejects.toMatchObject({
      statusCode: 400,
    });
    db.psychologistProfile.findFirst.mockResolvedValue(null);
    await expect(
      createAvailability('t1', 'u_adm', 'ADMIN', { ...future, psychologistId: 'psy-outro-tenant' }, NOW)
    ).rejects.toMatchObject({ statusCode: 404 });
  });
});

describe('disponibilidade: remoção', () => {
  it('horário de outro psicólogo → 404', async () => {
    db.psychologistProfile.findFirst.mockResolvedValue({ id: 'psy1' });
    db.availability.findFirst.mockResolvedValue(null);
    await expect(removeAvailability('t1', 'u_psy', 'PSYCHOLOGIST', 'av9')).rejects.toMatchObject({
      statusCode: 404,
    });
    expect(db.availability.findFirst.mock.calls[0][0].where).toMatchObject({ psychologistId: 'psy1' });
  });

  it('horário com consulta ativa → 409', async () => {
    db.psychologistProfile.findFirst.mockResolvedValue({ id: 'psy1' });
    db.availability.findFirst.mockResolvedValue({ id: 'av1' });
    db.appointment.findFirst.mockResolvedValue({ id: 'a1' });
    await expect(removeAvailability('t1', 'u_psy', 'PSYCHOLOGIST', 'av1')).rejects.toMatchObject({
      statusCode: 409,
    });
    expect(db.availability.delete).not.toHaveBeenCalled();
  });

  it('remove horário livre', async () => {
    db.psychologistProfile.findFirst.mockResolvedValue({ id: 'psy1' });
    db.availability.findFirst.mockResolvedValue({ id: 'av1' });
    db.appointment.findFirst.mockResolvedValue(null);
    db.availability.delete.mockResolvedValue({ id: 'av1' });
    await expect(removeAvailability('t1', 'u_psy', 'PSYCHOLOGIST', 'av1')).resolves.toEqual({
      id: 'av1',
    });
  });
});

describe('mensagens (RNE-020)', () => {
  const input = { recipientId: 'u_psy', body: 'Posso trocar para online?' };

  it('sem consulta registrada entre os dois → 403', async () => {
    db.user.findFirst.mockResolvedValue({ id: 'u_psy' });
    db.appointment.findFirst.mockResolvedValue(null);
    await expect(sendMessage('t1', 'u_pat', input)).rejects.toMatchObject({ statusCode: 403 });
    expect(db.message.create).not.toHaveBeenCalled();
  });

  it('destinatário de outro tenant ou inexistente → 404', async () => {
    db.user.findFirst.mockResolvedValue(null);
    await expect(sendMessage('t1', 'u_pat', input)).rejects.toMatchObject({ statusCode: 404 });
  });

  it('para si mesmo → 422', async () => {
    await expect(
      sendMessage('t1', 'u_pat', { ...input, recipientId: 'u_pat' })
    ).rejects.toMatchObject({ statusCode: 422 });
  });

  it('com consulta registrada → envia', async () => {
    db.user.findFirst.mockResolvedValue({ id: 'u_psy' });
    db.appointment.findFirst.mockResolvedValue({ id: 'a1' });
    db.message.create.mockResolvedValue({ id: 'm1' });
    await expect(sendMessage('t1', 'u_pat', input)).resolves.toEqual({ id: 'm1' });
  });
});
