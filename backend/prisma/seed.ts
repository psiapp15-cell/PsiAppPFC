import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

import { resolveDemoPassword } from './demo-password';

// Dados demo. Senha: DEMO_PASSWORD; só em desenvolvimento, sem a variável, "123456"
// (regras em ./demo-password.ts). Em produção exige ALLOW_DEMO_SEED=true + senha forte.

/** Data local (America/Sao_Paulo) daqui a `days` dias, como meia-noite UTC (formato de Availability.date). */
function localDay(days: number): Date {
  const now = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
  const ymd = now.toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' }); // YYYY-MM-DD
  return new Date(`${ymd}T00:00:00.000Z`);
}

async function upsertPsychologist(
  tenantId: string,
  passwordHash: string,
  rotatePassword: boolean,
  data: { name: string; email: string; crp: string; specialty: string; approach: string; bio: string; sessionPriceCents: number; city: string; state: string; ageRange: string }
) {
  const user = await prisma.user.upsert({
    where: { tenantId_email: { tenantId, email: data.email } },
    // Com DEMO_PASSWORD explícita, contas demo já existentes também recebem a senha nova.
    update: rotatePassword ? { passwordHash, failedLoginAttempts: 0, lockedUntil: null } : {},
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
      sessionPriceCents: data.sessionPriceCents,
      city: data.city,
      state: data.state,
      ageRange: data.ageRange,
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
  // Valida antes de tocar no banco: produção sem ALLOW_DEMO_SEED ou com senha fraca para aqui.
  const demo = resolveDemoPassword(process.env);
  const cost = Number(process.env.BCRYPT_COST) >= 10 ? Number(process.env.BCRYPT_COST) : 12;
  const tenant = await prisma.tenant.upsert({
    where: { slug: 'demo' },
    update: {},
    create: { name: 'Clínica Demo', slug: 'demo' },
  });

  const passwordHash = await bcrypt.hash(demo.password, cost);

  const ana = await upsertPsychologist(tenant.id, passwordHash, demo.explicit, {
    name: 'Dra. Ana Costa',
    email: 'ana.costa@email.com',
    crp: 'CRP 06/123456',
    specialty: 'Ansiedade',
    approach: 'Terapia Cognitivo-Comportamental',
    bio: 'Atendimento focado em ansiedade e estresse.',
    sessionPriceCents: 15000,
    city: 'Anápolis',
    state: 'GO',
    ageRange: 'Adultos',
  });

  const bruno = await upsertPsychologist(tenant.id, passwordHash, demo.explicit, {
    name: 'Dr. Bruno Lima',
    email: 'bruno.lima@email.com',
    crp: 'CRP 09/654321',
    specialty: 'Relacionamentos',
    approach: 'Psicanálise',
    bio: 'Atendimento a adultos com foco em relacionamentos e autoestima.',
    sessionPriceCents: 18000,
    city: 'Goiânia',
    state: 'GO',
    ageRange: 'Adultos e casais',
  });

  const patUser = await prisma.user.upsert({
    where: { tenantId_email: { tenantId: tenant.id, email: 'camila.souza@email.com' } },
    update: demo.explicit ? { passwordHash, failedLoginAttempts: 0, lockedUntil: null } : {},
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

  // Administração da clínica demo (RF-023): convites, profissionais, agenda e auditoria.
  await prisma.user.upsert({
    where: { tenantId_email: { tenantId: tenant.id, email: 'gestao@email.com' } },
    update: demo.explicit ? { passwordHash, failedLoginAttempts: 0, lockedUntil: null } : {},
    create: { tenantId: tenant.id, name: 'Gestão Clínica Demo', email: 'gestao@email.com', passwordHash, role: 'ADMIN' },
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
  // A senha só aparece no log quando é a padrão de desenvolvimento.
  const senha = demo.explicit ? 'a definida em DEMO_PASSWORD' : demo.password;
  console.log(
    `Logins demo (senha ${senha}): ana.costa@email.com e bruno.lima@email.com (psicólogos), camila.souza@email.com (paciente), gestao@email.com (clínica)`
  );
}

main()
  .then(() => prisma.$disconnect())
  .catch(async (e) => {
    console.error(e);
    await prisma.$disconnect();
    process.exit(1);
  });
