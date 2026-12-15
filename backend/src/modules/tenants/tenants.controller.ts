import { Body, Controller, Get, HttpCode, Post, Req, UseGuards } from '@nestjs/common';
import type { AuthenticatedRequest } from '../../common/types/authenticated-request';
import { requireTenant, requireUserId } from '../../common/http/request-context';
import { recordAuditLog } from '../audit/service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { createTenant, getTenant } from './service';
import { createTenantSchema, type CreateTenantInput } from './schemas';

/**
 * Provisório até RF-023 (clínicas e convites): rotas restritas ao administrador.
 * Antes eram públicas: qualquer pessoa listava todos os tenants e criava novos.
 */
@Controller('tenants')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('ADMIN')
export class TenantsController {
  /** Retorna apenas o tenant do administrador (lista com um item, formato mantido). */
  @Get()
  async list(@Req() req: AuthenticatedRequest) {
    const tenant = await getTenant(requireTenant(req));
    return tenant ? [tenant] : [];
  }

  @Post()
  @HttpCode(201)
  async create(
    @Req() req: AuthenticatedRequest,
    @Body(new ZodValidationPipe(createTenantSchema)) body: CreateTenantInput
  ) {
    const tenant = await createTenant(body);
    // Operação administrativa: fica na auditoria do tenant de quem criou.
    await recordAuditLog({
      tenantId: requireTenant(req),
      userId: requireUserId(req),
      action: 'TENANT_CRIADO',
      entity: 'Tenant',
      entityId: tenant.id,
      metadata: { slug: tenant.slug },
    });
    return tenant;
  }
}
