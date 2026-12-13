import { Controller, Get, Param, Req, UseGuards } from '@nestjs/common';
import type { AuthenticatedRequest } from '../../common/types/authenticated-request';
import { requireTenant, requireUserId } from '../../common/http/request-context';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { requirePsychologistProfileId } from '../../shared/auth/profiles';
import { listBonds, listBondsByPsychologist } from './service';

@Controller('therapeutic-bonds')
@UseGuards(JwtAuthGuard, RolesGuard)
export class TherapeuticBondsController {
  @Get()
  @Roles('ADMIN')
  list(@Req() req: AuthenticatedRequest) {
    return listBonds(requireTenant(req));
  }

  /** Vínculos do psicólogo autenticado. */
  @Get('me')
  @Roles('PSYCHOLOGIST')
  async listMine(@Req() req: AuthenticatedRequest) {
    const tenantId = requireTenant(req);
    const psychologistId = await requirePsychologistProfileId(tenantId, requireUserId(req));
    return listBondsByPsychologist(tenantId, psychologistId);
  }

  // Antes qualquer psicólogo listava os vínculos de outro psicólogo.
  @Get('psychologist/:psychologistId')
  @Roles('ADMIN')
  listByPsychologist(
    @Req() req: AuthenticatedRequest,
    @Param('psychologistId') psychologistId: string
  ) {
    return listBondsByPsychologist(requireTenant(req), psychologistId);
  }
}
