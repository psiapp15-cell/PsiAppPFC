import './nest-app';
import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { app } from './nest-app';
import { prisma } from '../src/shared/prisma/prismaClient';
import type { PrismaMock } from './helpers/prisma-mock';
import { signAccessToken } from '../src/shared/utils/jwt';
import { endBond } from '../src/modules/therapeutic-bonds/service';

const db = prisma as unknown as PrismaMock;
const NOW = new Date('2026-12-15T12:00:00.000Z');
const bond = (status: string) => ({
  id: 'b1',
  status,
  patient: { userId: 'u_pat' },
  psychologist: { user: { name: 'Dra. Ana' } },
});

function setup(status = 'ACTIVE', upcoming = 0) {
  db.psychologistProfile.findFirst.mockResolvedValue({ id: 'psy1' });
  db.therapeuticBond.findFirst.mockResolvedValue(status ? bond(status) : null);
  db.appointment.count.mockResolvedValue(upcoming);
  db.therapeuticBond.updateMany.mockResolvedValue({ count: 1 });
  db.notification.create.mockResolvedValue({ id: 'n1' });
  db.auditLog.create.mockResolvedValue({ id: 'l1' });
}

describe('vínculo: encerramento', () => {
  it('encerra, avisa o paciente e audita com o motivo', async () => {
    setup();
    const res = await endBond('t1', 'u_psy', 'pat1', { reason: 'Alta' }, NOW);

    expect(res).toMatchObject({ status: 'ENDED' });
    expect(db.therapeuticBond.updateMany.mock.calls[0][0]).toMatchObject({
      where: { id: 'b1', tenantId: 't1', status: 'ACTIVE' },
      data: { status: 'ENDED', endedAt: NOW },
    });
    const notice = db.notification.create.mock.calls[0][0].data;
    expect(notice.userId).toBe('u_pat');
    expect(notice.message).not.toContain('Alta');
    expect(db.auditLog.create.mock.calls[0][0].data).toMatchObject({
      action: 'THERAPEUTIC_BOND_END',
      metadata: { patientId: 'pat1', reason: 'Alta' },
    });
  });

  it('busca o vínculo pelo psicólogo do token', async () => {
    setup();
    await endBond('t1', 'u_psy', 'pat1', {}, NOW);
    expect(db.therapeuticBond.findFirst.mock.calls[0][0].where).toEqual({
      tenantId: 't1',
      patientId: 'pat1',
      psychologistId: 'psy1',
    });
  });

  it('sem vínculo ou pendente → 404', async () => {
    setup('');
    await expect(endBond('t1', 'u_psy', 'pat9', {}, NOW)).rejects.toMatchObject({ statusCode: 404 });
    setup('PENDING');
    await expect(endBond('t1', 'u_psy', 'pat1', {}, NOW)).rejects.toMatchObject({ statusCode: 404 });
  });

  it('já encerrado → 422', async () => {
    setup('ENDED');
    await expect(endBond('t1', 'u_psy', 'pat1', {}, NOW)).rejects.toMatchObject({ statusCode: 422 });
  });

  it('com consulta futura pendente ou confirmada → 409 e nada muda', async () => {
    setup('ACTIVE', 2);
    await expect(endBond('t1', 'u_psy', 'pat1', {}, NOW)).rejects.toMatchObject({
      statusCode: 409,
      code: 'VINCULO_COM_CONSULTAS',
    });
    expect(db.appointment.count.mock.calls[0][0].where).toMatchObject({
      status: { in: ['PENDENTE', 'CONFIRMADA'] },
      scheduledAt: { gt: NOW },
    });
    expect(db.therapeuticBond.updateMany).not.toHaveBeenCalled();
    expect(db.notification.create).not.toHaveBeenCalled();
  });

  it('alteração concorrente → 409', async () => {
    setup();
    db.therapeuticBond.updateMany.mockResolvedValue({ count: 0 });
    await expect(endBond('t1', 'u_psy', 'pat1', {}, NOW)).rejects.toMatchObject({
      code: 'ALTERACAO_CONCORRENTE',
    });
  });

  it('HTTP: paciente e admin não encerram vínculo', async () => {
    for (const role of ['PATIENT', 'ADMIN'] as const) {
      const token = signAccessToken({ sid: 'fam1', sub: 'u', role, tenantId: 't1' });
      const res = await request(app.getHttpServer())
        .patch('/api/therapeutic-bonds/patients/pat1/end')
        .set('Authorization', `Bearer ${token}`)
        .send({});
      expect(res.status).toBe(403);
    }
  });
});
