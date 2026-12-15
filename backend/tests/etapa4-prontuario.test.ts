import './nest-app';
import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { app } from './nest-app';
import { prisma } from '../src/shared/prisma/prismaClient';
import type { PrismaMock } from './helpers/prisma-mock';
import { signAccessToken } from '../src/shared/utils/jwt';
import { decryptRecord, encryptRecord } from '../src/shared/crypto/medical-record-cipher';
import {
  createRecordEntry,
  getPatientRecord,
  listRecordPatients,
} from '../src/modules/medical-records/service';

const db = prisma as unknown as PrismaMock;
const ctx = { tenantId: 't1', bondId: 'b1' };
const activeBond = { id: 'b1', status: 'ACTIVE', patientId: 'pat1', psychologistId: 'psy1' };

function asPsychologist(bond: unknown = activeBond) {
  db.psychologistProfile.findFirst.mockResolvedValue({ id: 'psy1' });
  db.therapeuticBond.findFirst.mockResolvedValue(bond);
  db.auditLog.create.mockResolvedValue({ id: 'log1' });
}

describe('prontuário: criptografia', () => {
  it('cifra com AES-256-GCM e volta ao texto original', () => {
    const stored = encryptRecord('Paciente relata melhora do sono.', ctx);
    expect(stored).toMatch(/^v1:/);
    expect(stored).not.toContain('melhora');
    expect(decryptRecord(stored, ctx)).toBe('Paciente relata melhora do sono.');
  });

  it('IV aleatório: o mesmo texto gera cifrados diferentes', () => {
    expect(encryptRecord('igual', ctx)).not.toBe(encryptRecord('igual', ctx));
  });

  it('conteúdo copiado para outro vínculo não decifra (AAD)', () => {
    const stored = encryptRecord('sigilo', ctx);
    expect(() => decryptRecord(stored, { tenantId: 't1', bondId: 'b2' })).toThrow();
    expect(() => decryptRecord(stored, { tenantId: 't2', bondId: 'b1' })).toThrow();
  });

  it('conteúdo adulterado não decifra', () => {
    const [v, iv, tag, data] = encryptRecord('sigilo', ctx).split(':');
    const flipped = Buffer.from(data, 'base64');
    flipped[0] ^= 1;
    expect(() => decryptRecord([v, iv, tag, flipped.toString('base64')].join(':'), ctx)).toThrow();
  });
});

describe('prontuário: vínculo terapêutico', () => {
  it('sem vínculo → 404 e nada é lido', async () => {
    asPsychologist(null);
    await expect(getPatientRecord('t1', 'u_psy', 'pat9')).rejects.toMatchObject({
      statusCode: 404,
      code: 'VINCULO_INEXISTENTE',
    });
    expect(db.medicalRecord.findMany).not.toHaveBeenCalled();
    expect(db.therapeuticBond.findFirst.mock.calls[0][0].where).toEqual({
      tenantId: 't1',
      patientId: 'pat9',
      psychologistId: 'psy1',
    });
  });

  it('vínculo pendente não dá acesso', async () => {
    asPsychologist({ ...activeBond, status: 'PENDING' });
    await expect(getPatientRecord('t1', 'u_psy', 'pat1')).rejects.toMatchObject({ statusCode: 404 });
  });

  it('vínculo encerrado: lê, mas não escreve', async () => {
    asPsychologist({ ...activeBond, status: 'ENDED' });
    db.patientProfile.findFirst.mockResolvedValue({ id: 'pat1', user: { name: 'Camila' } });
    db.medicalRecord.findMany.mockResolvedValue([]);
    await expect(getPatientRecord('t1', 'u_psy', 'pat1')).resolves.toMatchObject({ canWrite: false });

    await expect(createRecordEntry('t1', 'u_psy', 'pat1', { content: 'x' })).rejects.toMatchObject({
      statusCode: 422,
      code: 'VINCULO_INATIVO',
    });
    expect(db.medicalRecord.create).not.toHaveBeenCalled();
  });

  it('lista só vínculos do psicólogo autenticado no tenant', async () => {
    db.psychologistProfile.findFirst.mockResolvedValue({ id: 'psy1' });
    db.therapeuticBond.findMany.mockResolvedValue([
      {
        id: 'b1',
        status: 'ACTIVE',
        startedAt: new Date('2026-03-10'),
        endedAt: null,
        patientId: 'pat1',
        patient: { user: { name: 'Camila' } },
        _count: { medicalRecords: 2 },
        medicalRecords: [{ createdAt: new Date('2026-12-01') }],
      },
    ]);
    const list = await listRecordPatients('t1', 'u_psy');
    expect(db.therapeuticBond.findMany.mock.calls[0][0].where).toMatchObject({
      tenantId: 't1',
      psychologistId: 'psy1',
    });
    expect(list[0]).toMatchObject({ patientName: 'Camila', entryCount: 2 });
  });
});

describe('prontuário: leitura e escrita', () => {
  it('leitura decifra, aninha adendos e grava auditoria sem conteúdo', async () => {
    asPsychologist();
    db.patientProfile.findFirst.mockResolvedValue({ id: 'pat1', user: { name: 'Camila' } });
    db.medicalRecord.findMany.mockResolvedValue([
      { id: 'r1', content: encryptRecord('Sessão 1', ctx), addendumOfId: null, createdAt: new Date('2026-12-01') },
      { id: 'r2', content: encryptRecord('Correção da sessão 1', ctx), addendumOfId: 'r1', createdAt: new Date('2026-12-02') },
      { id: 'r3', content: encryptRecord('Sessão 2', ctx), addendumOfId: null, createdAt: new Date('2026-12-08') },
    ]);

    const record = await getPatientRecord('t1', 'u_psy', 'pat1');

    expect(record.entries.map((e) => e.content)).toEqual(['Sessão 1', 'Sessão 2']);
    expect(record.entries[0].addenda.map((a) => a.content)).toEqual(['Correção da sessão 1']);
    const log = db.auditLog.create.mock.calls[0][0].data;
    expect(log).toMatchObject({ action: 'MEDICAL_RECORD_READ', userId: 'u_psy', tenantId: 't1' });
    expect(JSON.stringify(log)).not.toContain('Sessão');
  });

  it('auditoria falhou → leitura falha (não devolve conteúdo sem registro)', async () => {
    asPsychologist();
    db.patientProfile.findFirst.mockResolvedValue({ id: 'pat1', user: { name: 'Camila' } });
    db.medicalRecord.findMany.mockResolvedValue([]);
    db.auditLog.create.mockRejectedValue(new Error('db down'));
    await expect(getPatientRecord('t1', 'u_psy', 'pat1')).rejects.toThrow();
  });

  it('novo registro é gravado cifrado, com vínculo e autor do token', async () => {
    asPsychologist();
    db.medicalRecord.create.mockResolvedValue({ id: 'r9', addendumOfId: null, createdAt: new Date() });

    const created = await createRecordEntry('t1', 'u_psy', 'pat1', { content: 'Texto clínico' });

    const data = db.medicalRecord.create.mock.calls[0][0].data;
    expect(data).toMatchObject({ tenantId: 't1', bondId: 'b1', patientId: 'pat1', psychologistId: 'psy1' });
    expect(data.content).not.toContain('Texto clínico');
    expect(decryptRecord(data.content, ctx)).toBe('Texto clínico');
    expect(created.content).toBe('Texto clínico');
    expect(db.auditLog.create.mock.calls[0][0].data.action).toBe('MEDICAL_RECORD_CREATE');
  });

  it('adendo precisa apontar para registro original do mesmo prontuário', async () => {
    asPsychologist();
    db.medicalRecord.findFirst.mockResolvedValue(null);
    await expect(
      createRecordEntry('t1', 'u_psy', 'pat1', { content: 'x', addendumOfId: 'r-de-outro' })
    ).rejects.toMatchObject({ statusCode: 404 });
    expect(db.medicalRecord.findFirst.mock.calls[0][0].where).toMatchObject({ tenantId: 't1', bondId: 'b1' });

    db.medicalRecord.findFirst.mockResolvedValue({ id: 'r2', addendumOfId: 'r1' });
    await expect(
      createRecordEntry('t1', 'u_psy', 'pat1', { content: 'x', addendumOfId: 'r2' })
    ).rejects.toMatchObject({ statusCode: 422 });
    expect(db.medicalRecord.create).not.toHaveBeenCalled();
  });

  it('adendo válido gera auditoria própria', async () => {
    asPsychologist();
    db.medicalRecord.findFirst.mockResolvedValue({ id: 'r1', addendumOfId: null });
    db.medicalRecord.create.mockResolvedValue({ id: 'r5', addendumOfId: 'r1', createdAt: new Date() });
    await createRecordEntry('t1', 'u_psy', 'pat1', { content: 'Complemento', addendumOfId: 'r1' });
    expect(db.auditLog.create.mock.calls[0][0].data.action).toBe('MEDICAL_RECORD_ADDENDUM');
  });
});

describe('prontuário: HTTP', () => {
  const http = () => request(app.getHttpServer());
  const patient = signAccessToken({ sid: 'fam1', sub: 'u_pat', role: 'PATIENT', tenantId: 't1' });
  const admin = signAccessToken({ sid: 'fam1', sub: 'u_adm', role: 'ADMIN', tenantId: 't1' });
  const psychologist = signAccessToken({ sid: 'fam1', sub: 'u_psy', role: 'PSYCHOLOGIST', tenantId: 't1' });

  it.each([
    ['paciente', patient],
    ['administrador', admin],
  ])('%s não acessa prontuário → 403', async (_label, token) => {
    expect((await http().get('/api/medical-records/patients').set('Authorization', `Bearer ${token}`)).status).toBe(403);
    expect(
      (await http().get('/api/medical-records/patients/pat1').set('Authorization', `Bearer ${token}`)).status
    ).toBe(403);
    expect(
      (
        await http()
          .post('/api/medical-records/patients/pat1')
          .set('Authorization', `Bearer ${token}`)
          .send({ content: 'x' })
      ).status
    ).toBe(403);
  });

  it('registro vazio → 400', async () => {
    const res = await http()
      .post('/api/medical-records/patients/pat1')
      .set('Authorization', `Bearer ${psychologist}`)
      .send({ content: '   ' });
    expect(res.status).toBe(400);
  });

  it('não existe edição nem exclusão', async () => {
    for (const method of ['patch', 'put', 'delete'] as const) {
      const res = await http()[method]('/api/medical-records/patients/pat1').set('Authorization', `Bearer ${psychologist}`);
      expect(res.status).toBe(404);
    }
  });

  it('psicólogo cria registro → 201', async () => {
    asPsychologist();
    db.medicalRecord.create.mockResolvedValue({ id: 'r9', addendumOfId: null, createdAt: new Date() });
    const res = await http()
      .post('/api/medical-records/patients/pat1')
      .set('Authorization', `Bearer ${psychologist}`)
      .send({ content: 'Evolução' });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ id: 'r9', content: 'Evolução' });
  });
});
