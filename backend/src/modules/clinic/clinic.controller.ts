import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Request } from 'express';
import type { AuthenticatedRequest } from '../../common/types/authenticated-request';
import { requireTenant, requireUserId } from '../../common/http/request-context';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { env } from '../../config/env';
import * as clinic from './service';
import {
  agendaQuerySchema,
  inviteSchema,
  professionalStatusSchema,
  registerClinicSchema,
  type AgendaQuery,
  type RegisterClinicInput,
} from './schemas';

@Controller('auth')
export class ClinicRegistrationController {
  @Post('register-clinic')
  @Throttle({ default: { limit: env.AUTH_RATE_LIMIT_PER_MINUTE, ttl: 60_000 } })
  @HttpCode(201)
  register(@Body(new ZodValidationPipe(registerClinicSchema)) body: RegisterClinicInput, @Req() req: Request) {
    return clinic.registerClinic(body, req.ip);
  }
}

/** Administração da própria clínica (RF-023). O tenant vem sempre do token. */
@Controller('tenants/me')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('ADMIN')
export class ClinicController {
  @Get()
  get(@Req() req: AuthenticatedRequest) {
    return clinic.getClinic(requireTenant(req));
  }

  @Get('agenda')
  agenda(@Req() req: AuthenticatedRequest, @Query(new ZodValidationPipe(agendaQuerySchema)) query: AgendaQuery) {
    return clinic.clinicAgenda(requireTenant(req), query);
  }

  @Post('invites')
  @HttpCode(201)
  invite(@Req() req: AuthenticatedRequest, @Body(new ZodValidationPipe(inviteSchema)) body: { email: string }) {
    return clinic.invitePsychologist(requireTenant(req), requireUserId(req), body.email);
  }

  @Delete('invites/:id')
  @HttpCode(204)
  revoke(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    return clinic.revokeInvite(requireTenant(req), requireUserId(req), id);
  }

  @Patch('professionals/:id')
  setActive(
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(professionalStatusSchema)) body: { active: boolean }
  ) {
    return clinic.setProfessionalActive(requireTenant(req), requireUserId(req), id, body.active);
  }
}
