import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { AuthenticatedRequest } from '../../common/types/authenticated-request';
import { requireTenant, requireUserId } from '../../common/http/request-context';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { AppError } from '../../shared/errors/AppError';
import * as appointments from './service';
import {
  createAppointmentSchema,
  historyQuerySchema,
  rescheduleSchema,
  statusReasonSchema,
  type CreateAppointmentInput,
  type HistoryQuery,
  type RescheduleInput,
  type StatusReasonInput,
} from './schemas';

@Controller('appointments')
@UseGuards(JwtAuthGuard, RolesGuard)
export class AppointmentsController {
  @Get('me')
  listMine(@Req() req: AuthenticatedRequest) {
    if (!req.user) throw new AppError(401, 'Não autenticado.');
    return appointments.listForUser(requireTenant(req), requireUserId(req), req.user.role);
  }

  @Get('history')
  @Roles('PATIENT', 'PSYCHOLOGIST')
  history(@Req() req: AuthenticatedRequest, @Query(new ZodValidationPipe(historyQuerySchema)) query: HistoryQuery) {
    return appointments.listHistory(requireTenant(req), requireUserId(req), req.user!.role, query);
  }

  // Listagens por id arbitrário ficam restritas ao administrador; paciente e
  // psicólogo usam GET /appointments/me (antes qualquer usuário listava as de outro).
  @Get('psychologist/:psychologistId')
  @Roles('ADMIN')
  listByPsychologist(
    @Req() req: AuthenticatedRequest,
    @Param('psychologistId') psychologistId: string
  ) {
    return appointments.listByPsychologist(requireTenant(req), psychologistId);
  }

  @Get('patient/:patientId')
  @Roles('ADMIN')
  listByPatient(@Req() req: AuthenticatedRequest, @Param('patientId') patientId: string) {
    return appointments.listByPatient(requireTenant(req), patientId);
  }

  @Post()
  @HttpCode(201)
  @Roles('PATIENT')
  create(
    @Req() req: AuthenticatedRequest,
    @Body(new ZodValidationPipe(createAppointmentSchema)) body: CreateAppointmentInput
  ) {
    return appointments.createRequest(requireTenant(req), requireUserId(req), body);
  }

  @Patch(':id/accept')
  @Roles('PSYCHOLOGIST')
  accept(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    return appointments.accept(requireTenant(req), requireUserId(req), id);
  }

  @Patch(':id/reject')
  @Roles('PSYCHOLOGIST')
  reject(
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(statusReasonSchema)) body: StatusReasonInput
  ) {
    return appointments.reject(requireTenant(req), requireUserId(req), id, body);
  }

  @Patch(':id/cancel')
  @Roles('PATIENT', 'PSYCHOLOGIST')
  cancel(
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(statusReasonSchema)) body: StatusReasonInput
  ) {
    if (!req.user) throw new AppError(401, 'Não autenticado.');
    return appointments.cancel(requireTenant(req), requireUserId(req), req.user.role, id, body);
  }

  /** RF-007 / RNE-016: pede um novo horário para uma consulta confirmada. */
  @Post(':id/reschedule')
  @HttpCode(201)
  @Roles('PATIENT')
  reschedule(
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(rescheduleSchema)) body: RescheduleInput
  ) {
    return appointments.reschedule(requireTenant(req), requireUserId(req), id, body);
  }

  /** RF-019 / RNE-018: desfecho, só depois do horário de início. */
  @Patch(':id/complete')
  @Roles('PSYCHOLOGIST')
  complete(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    return appointments.registerOutcome(requireTenant(req), requireUserId(req), id, 'REALIZADA');
  }

  @Patch(':id/no-show')
  @Roles('PSYCHOLOGIST')
  noShow(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    return appointments.registerOutcome(requireTenant(req), requireUserId(req), id, 'NAO_COMPARECEU');
  }
}
