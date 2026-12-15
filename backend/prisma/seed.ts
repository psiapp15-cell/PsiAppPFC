import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

// Dados demo. Senha 123456 para todos (o login aceita; o cadastro novo exige a regra do RF-001).
const DEMO_PASSWORD = '123456';

/** Data local (America/Sao_Paulo) daqui a `days` dias, como meia-noite UTC (formato de Availability.date). */
function localDay(days: number): Date {
  const now = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
  const ymd = now.toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' }); // YYYY-MM-DD
  return new Date(`${ymd}T00:00:00.000Z`);
}

async function upsertPsychologist(
  tenantId: string,
  passwordHash: string,
  data: { name: string; email: string; crp: string; specialty: string; approach: string; bio: string }
) {
  const user = await prisma.user.upsert({
    where: { tenantId_email: { tenantId, email: data.email } },
    update: {},
    create: { tenantId, name: data.name, email: data.email, passwordHash, role: 'PSYCHOLOGIST' },
  });
  return prisma.psychologistProfile.upsert({
    where: { userId: user.id },
    update: {},
    create: {
      tenantId,
      userId: user.id,
      crp: data.crp,
      specialty: data.specialty,
      approach: data.approach,
      bio: data.bio,
    },
  });
}

/** Recria os horários livres futuros; horários com consulta ativa são preservados. */
async function resetFreeSlots(
  tenantId: string,
  psychologistId: string,
  slots: Array<{ days: number; time: string; modality: string }>
) {
  await prisma.availability.deleteMany({ where: { tenantId, psychologistId, isBooked: false } });
  for (const s of slots) {
    const date = localDay(s.days);
    const exists = await prisma.availability.findFirst({
      where: { tenantId, psychologistId, date, time: s.time },
    });
    if (!exists) {
      await prisma.availability.create({
        data: { tenantId, psychologistId, date, time: s.time, modality: s.modality },
      });
    }
  }
}

async function main() {
  // Contas demo com senha conhecida (123456): nunca em produção.
  if (process.env.NODE_ENV === 'production' && process.env.ALLOW_DEMO_SEED !== 'true') {
    throw new Error(
      'Seed de demonstração recusado em produção (cria contas com senha 123456). ' +
        'Para um ambiente de apresentação, defina ALLOW_DEMO_SEED=true de forma consciente.'
    );
  }
  const tenant = await prisma.tenant.upsert({
    where: { slug: 'demo' },
    update: {},
    create: { name: 'Clínica Demo', slug: 'demo' },
  });

  const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 10);

  const ana = await upsertPsychologist(tenant.id, passwordHash, {
    name: 'Dra. Ana Costa',
    email: 'ana.costa@email.com',
    crp: 'CRP 06/123456',
    specialty: 'Ansiedade',
    approach: 'Terapia Cognitivo-Comportamental',
    bio: 'Atendimento focado em ansiedade e estresse.',
  });

  const bruno = await upsertPsychologist(tenant.id, passwordHash, {
    name: 'Dr. Bruno Lima',
    email: 'bruno.lima@email.com',
    crp: 'CRP 09/654321',
    specialty: 'Relacionamentos',
    approach: 'Psicanálise',
    bio: 'Atendimento a adultos com foco em relacionamentos e autoestima.',
  });

  const patUser = await prisma.user.upsert({
    where: { tenantId_email: { tenantId: tenant.id, email: 'camila.souza@email.com' } },
    update: {},
    create: {
      tenantId: tenant.id,
      name: 'Camila Souza',
      email: 'camila.souza@email.com',
      passwordHash,
      role: 'PATIENT',
    },
  });
  await prisma.patientProfile.upsert({
    where: { userId: patUser.id },
    update: {},
    create: { tenantId: tenant.id, userId: patUser.id },
  });

  // Horários sempre no futuro em relação à data em que o seed roda (RNE-013: 2 h a 60 dias).
  await resetFreeSlots(tenant.id, ana.id, [
    { days: 2, time: '14:00', modality: 'ONLINE' },
    { days: 3, time: '09:00', modality: 'PRESENCIAL' },
    { days: 5, time: '17:00', modality: 'ONLINE' },
    { days: 8, time: '10:00', modality: 'ONLINE' },
  ]);
  await resetFreeSlots(tenant.id, bruno.id, [
    { days: 2, time: '15:00', modality: 'PRESENCIAL' },
    { days: 4, time: '11:00', modality: 'ONLINE' },
  ]);

  console.log('Seed concluído.');
  console.log(`Tenant: ${tenant.slug} (${tenant.id})`);
  console.log(
    `Logins demo (senha ${DEMO_PASSWORD}): ana.costa@email.com e bruno.lima@email.com (psicólogos), camila.souza@email.com (paciente)`
  );
}

main()
  .then(() => prisma.$disconnect())
  .catch(async (e) => {
    console.error(e);
    await prisma.$disconnect();
    process.exit(1);
  });
