import { Body, Controller, Get, Param, Patch, Req, UseGuards } from '@nestjs/common';
import type { AuthenticatedRequest } from '../../common/types/authenticated-request';
import { requireTenant, requireUserId } from '../../common/http/request-context';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { requirePsychologistProfileId } from '../../shared/auth/profiles';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { endBond, endBondAsPatient, listBonds, listBondsByPsychologist, listBondsForPatient } from './service';
import { endBondSchema, type EndBondInput } from './schemas';

@Controller('therapeutic-bonds')
@UseGuards(JwtAuthGuard, RolesGuard)
export class TherapeuticBondsController {
  @Get()
  @Roles('ADMIN')
  list(@Req() req: AuthenticatedRequest) {
    return listBonds(requireTenant(req));
  }

  /** Profissionais do paciente autenticado (RF-020). */
  @Get('mine')
  @Roles('PATIENT')
  listAsPatient(@Req() req: AuthenticatedRequest) {
    return listBondsForPatient(requireTenant(req), requireUserId(req));
  }

  @Patch('psychologists/:psychologistId/end')
  @Roles('PATIENT')
  endAsPatient(
    @Req() req: AuthenticatedRequest,
    @Param('psychologistId') psychologistId: string,
    @Body(new ZodValidationPipe(endBondSchema)) body: EndBondInput
  ) {
    return endBondAsPatient(requireTenant(req), requireUserId(req), psychologistId, body);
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

  /** Encerra o vínculo do psicólogo autenticado com o paciente (RF-020). */
  @Patch('patients/:patientId/end')
  @Roles('PSYCHOLOGIST')
  end(
    @Req() req: AuthenticatedRequest,
    @Param('patientId') patientId: string,
    @Body(new ZodValidationPipe(endBondSchema)) body: EndBondInput
  ) {
    return endBond(requireTenant(req), requireUserId(req), patientId, body);
  }
}
