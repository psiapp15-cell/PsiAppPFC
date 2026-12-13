import { Controller, Get, Param, Req, UseGuards } from '@nestjs/common';
import type { AuthenticatedRequest } from '../../common/types/authenticated-request';
import { requireTenant, requireUserId } from '../../common/http/request-context';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { getPatientById, listPatients } from './service';

@Controller('patients')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('PSYCHOLOGIST', 'ADMIN')
export class PatientsController {
  @Get()
  list(@Req() req: AuthenticatedRequest) {
    return listPatients(requireTenant(req), requireUserId(req), req.user?.role ?? '');
  }

  @Get(':id')
  getById(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    return getPatientById(requireTenant(req), requireUserId(req), req.user?.role ?? '', id);
  }
}
