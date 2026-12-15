import { Body, Controller, Get, HttpCode, Param, Post, Req, UseGuards } from '@nestjs/common';
import type { AuthenticatedRequest } from '../../common/types/authenticated-request';
import { requireTenant, requireUserId } from '../../common/http/request-context';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { createRecordEntry, getPatientRecord, listRecordPatients } from './service';
import { createRecordSchema, type CreateRecordInput } from './schemas';

/**
 * Prontuário (RF-015). Só psicólogo; regras de acesso em ./service.ts.
 * Sem PATCH/DELETE: registros são imutáveis, correção é adendo.
 */
@Controller('medical-records')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('PSYCHOLOGIST')
export class MedicalRecordsController {
  @Get('patients')
  patients(@Req() req: AuthenticatedRequest) {
    return listRecordPatients(requireTenant(req), requireUserId(req));
  }

  @Get('patients/:patientId')
  get(@Req() req: AuthenticatedRequest, @Param('patientId') patientId: string) {
    return getPatientRecord(requireTenant(req), requireUserId(req), patientId);
  }

  @Post('patients/:patientId')
  @HttpCode(201)
  create(
    @Req() req: AuthenticatedRequest,
    @Param('patientId') patientId: string,
    @Body(new ZodValidationPipe(createRecordSchema)) body: CreateRecordInput
  ) {
    return createRecordEntry(requireTenant(req), requireUserId(req), patientId, body);
  }
}
