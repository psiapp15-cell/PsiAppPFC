import { Controller, Get, Param, Query, Req, UseGuards } from '@nestjs/common';
import type { AuthenticatedRequest } from '../../common/types/authenticated-request';
import { requireTenant } from '../../common/http/request-context';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { getPsychologistById, searchPsychologists } from './service';

@Controller('psychologists')
@UseGuards(JwtAuthGuard)
export class PsychologistsController {
  /** Busca com filtros permitidos e paginação (RF-006, RF-010). */
  @Get()
  list(@Req() req: AuthenticatedRequest, @Query() query: Record<string, unknown>) {
    return searchPsychologists(requireTenant(req), query ?? {});
  }

  @Get(':id')
  getById(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    return getPsychologistById(requireTenant(req), id);
  }
}
