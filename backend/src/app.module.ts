import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { env } from './config/env';
import { PrismaModule } from './prisma/prisma.module';
import { TenantMiddleware } from './common/middleware/tenant.middleware';
import { HealthController } from './health/health.controller';
import { AuthModule } from './modules/auth/auth.module';
import { UsersModule } from './modules/users/users.module';
import { PatientsModule } from './modules/patients/patients.module';
import { PsychologistsModule } from './modules/psychologists/psychologists.module';
import { TenantsModule } from './modules/tenants/tenants.module';
import { SchedulingModule } from './modules/scheduling/scheduling.module';
import { AvailabilityModule } from './modules/scheduling/availability.module';
import { AppointmentsModule } from './modules/appointments/appointments.module';
import { TherapeuticBondsModule } from './modules/therapeutic-bonds/therapeutic-bonds.module';
import { MedicalRecordsModule } from './modules/medical-records/medical-records.module';
import { MessagesModule } from './modules/messages/messages.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { AccountModule } from './modules/account/account.module';
import { ClinicModule } from './modules/clinic/clinic.module';
import { DashboardModule } from './modules/dashboard/dashboard.module';
import { AuditModule } from './modules/audit/audit.module';

@Module({
  imports: [
    // RNF-013: limite de requisições por IP. Login e cadastro têm limite
    // próprio, menor (AUTH_RATE_LIMIT_PER_MINUTE, auth.controller.ts). Os testes desligam com THROTTLE_DISABLED.
    ThrottlerModule.forRoot({
      throttlers: [{ name: 'default', ttl: 60_000, limit: env.RATE_LIMIT_PER_MINUTE }],
      errorMessage: 'Muitas requisições. Aguarde um minuto e tente de novo.',
      skipIf: () => process.env.THROTTLE_DISABLED === 'true',
    }),
    PrismaModule,
    AuthModule,
    // Antes de Users e Tenants: rotas fixas (users/me/...) vêm antes de :id.
    AccountModule,
    ClinicModule,
    DashboardModule,
    UsersModule,
    PatientsModule,
    PsychologistsModule,
    TenantsModule,
    SchedulingModule,
    AvailabilityModule,
    AppointmentsModule,
    TherapeuticBondsModule,
    MedicalRecordsModule,
    MessagesModule,
    NotificationsModule,
    AuditModule,
  ],
  controllers: [HealthController],
  providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(TenantMiddleware).forRoutes('*');
  }
}
