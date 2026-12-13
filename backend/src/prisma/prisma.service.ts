import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { prisma } from '../shared/prisma/prismaClient';

/**
 * Ponto de injeção do cliente Prisma.
 *
 * Antes esta classe estendia PrismaClient e criava um segundo cliente (com pool
 * próprio) que nenhum módulo usava. Agora ela expõe o mesmo singleton usado pelos
 * services e o desconecta no encerramento da aplicação. A migração dos services
 * para injeção de dependência (com extensão multi-tenant) está na etapa 3.
 */
@Injectable()
export class PrismaService implements OnModuleDestroy {
  readonly client = prisma;

  async onModuleDestroy() {
    await prisma.$disconnect();
  }
}
