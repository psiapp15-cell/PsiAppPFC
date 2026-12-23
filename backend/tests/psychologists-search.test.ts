import { describe, it, expect } from 'vitest';
import { prisma } from '../src/shared/prisma/prismaClient';
import type { PrismaMock } from './helpers/prisma-mock';
import { getPsychologistById, searchPsychologists } from '../src/modules/psychologists/service';
import { ALLOWED_SEARCH_PARAMS } from '../src/modules/psychologists/schemas';

/** RF-006 (busca com filtros e paginação) e RF-010 / RNE-009 (lista fechada de filtros). */
const db = prisma as unknown as PrismaMock;

// 01/12/2026 12:00 UTC = 09:00 em São Paulo (terça-feira)
const NOW = new Date('2026-12-01T12:00:00.000Z');

function slotRow(id: string, ymd: string, time: string, modality = 'ONLINE') {
  return { id, date: new Date(`${ymd}T00:00:00.000Z`), time, modality, isBooked: false };
}

function profile(id: string, name: string, availabilities: ReturnType<typeof slotRow>[]) {
  return {
    id,
    tenantId: 't1',
    crp: '06/123456',
    specialty: 'Ansiedade',
    approach: 'TCC',
    bio: null,
    user: { id: `u_${id}`, name, email: `${id}@ex.com` },
    availabilities,
  };
}

const ana = profile('psy1', 'Dra. Ana', [
  slotRow('a-hoje-cedo', '2026-12-01', '10:00'), // só 1 h de antecedência: não pode ser solicitado
  slotRow('a-qui-tarde', '2026-12-03', '15:00'), // quinta, tarde
  slotRow('a-sab-manha', '2026-12-05', '09:00', 'PRESENCIAL'), // sábado, manhã
]);
const bruno = profile('psy2', 'Dr. Bruno', [slotRow('b-qua-noite', '2026-12-02', '19:00')]); // quarta, noite
const carla = profile('psy3', 'Dra. Carla', []); // sem horários

describe('lista de permissões (RF-010)', () => {
  it('a lista de filtros aceitos é exatamente esta (ampliar exige revisão)', () => {
    expect([...ALLOWED_SEARCH_PARAMS]).toEqual([
      'specialty',
      'approach',
      'modality',
      'weekday',
      'date',
      'period',
      'city',
      'state',
      'maxPrice',
      'sort',
      'page',
      'pageSize',
    ]);
  });

  it.each(['genero', 'gender', 'idade', 'religiao', 'raca', 'orientacao', 'location', 'ageRange'])(
    'parâmetro "%s" → 400 FILTRO_NAO_PERMITIDO',
    async (param) => {
      await expect(searchPsychologists('t1', { [param]: 'x' }, NOW)).rejects.toMatchObject({
        statusCode: 400,
        code: 'FILTRO_NAO_PERMITIDO',
      });
      expect(db.psychologistProfile.findMany).not.toHaveBeenCalled();
    }
  );

  it('valor inválido em filtro permitido → 400 VALIDACAO', async () => {
    await expect(searchPsychologists('t1', { period: 'madrugada' }, NOW)).rejects.toMatchObject({
      statusCode: 400,
      code: 'VALIDACAO',
    });
  });
});

describe('busca (RF-006)', () => {
  it('sem filtros: envelope paginado, só horários que ainda podem ser solicitados, ordem por próximo horário', async () => {
    db.psychologistProfile.findMany.mockResolvedValue([carla, ana, bruno]);

    const res = await searchPsychologists('t1', {}, NOW);

    expect(res).toMatchObject({ page: 1, pageSize: 12, total: 3 });
    expect(res.items.map((p) => p.id)).toEqual(['psy2', 'psy1', 'psy3']); // quarta, quinta, sem horário
    const anaItem = res.items.find((p) => p.id === 'psy1')!;
    expect(anaItem.availabilities.map((s) => s.id)).toEqual(['a-qui-tarde', 'a-sab-manha']);
    expect(anaItem.nextSlot?.id).toBe('a-qui-tarde');
  });

  it('especialidade e abordagem filtram no banco (sem diferenciar maiúsculas)', async () => {
    db.psychologistProfile.findMany.mockResolvedValue([]);
    await searchPsychologists('t1', { specialty: 'ansiedade', approach: 'tcc' }, NOW);
    expect(db.psychologistProfile.findMany.mock.calls[0][0].where).toEqual({
      tenantId: 't1',
      active: true,
      specialty: { equals: 'ansiedade', mode: 'insensitive' },
      approach: { contains: 'tcc', mode: 'insensitive' },
    });
  });

  it('dia da semana ("Sáb" do front) filtra pelos horários livres', async () => {
    db.psychologistProfile.findMany.mockResolvedValue([ana, bruno, carla]);
    const res = await searchPsychologists('t1', { weekday: 'Sáb' }, NOW);
    expect(res.items.map((p) => p.id)).toEqual(['psy1']);
    expect(res.items[0].nextSlot?.id).toBe('a-sab-manha');
  });

  it('modalidade em minúsculas ("presencial") é aceita', async () => {
    db.psychologistProfile.findMany.mockResolvedValue([ana, bruno]);
    const res = await searchPsychologists('t1', { modality: 'presencial' }, NOW);
    expect(res.items.map((p) => p.id)).toEqual(['psy1']);
  });

  it('período do dia e data', async () => {
    db.psychologistProfile.findMany.mockResolvedValue([ana, bruno]);
    expect((await searchPsychologists('t1', { period: 'noite' }, NOW)).items.map((p) => p.id)).toEqual(['psy2']);
    expect((await searchPsychologists('t1', { date: '2026-12-03' }, NOW)).items.map((p) => p.id)).toEqual(['psy1']);
  });

  it('paginação', async () => {
    db.psychologistProfile.findMany.mockResolvedValue([ana, bruno, carla]);
    const res = await searchPsychologists('t1', { page: '2', pageSize: '2', sort: 'nome' }, NOW);
    expect(res).toMatchObject({ page: 2, pageSize: 2, total: 3 });
    expect(res.items.map((p) => p.id)).toEqual(['psy3']); // Ana, Bruno | Carla
  });
});

describe('perfil (GET /psychologists/:id)', () => {
  it('não devolve horário com menos de 2 h de antecedência', async () => {
    db.psychologistProfile.findFirst.mockResolvedValue(ana);
    const res = await getPsychologistById('t1', 'psy1', NOW);
    expect(res.availabilities.map((s) => s.id)).toEqual(['a-qui-tarde', 'a-sab-manha']);
  });
});
