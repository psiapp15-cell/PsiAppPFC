import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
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
import {
  createAvailability,
  listAvailabilityByPsychologist,
  listMyAvailability,
  removeAvailability,
  updateAvailability,
} from './service';
import {
  createAvailabilitySchema,
  updateAvailabilitySchema,
  type CreateAvailabilityInput,
  type UpdateAvailabilityInput,
} from './schemas';

@Controller('scheduling')
@UseGuards(JwtAuthGuard, RolesGuard)
export class SchedulingController {
  /** Horários do psicólogo autenticado, de hoje em diante (etapa 2). */
  @Get('me')
  @Roles('PSYCHOLOGIST')
  listMine(@Req() req: AuthenticatedRequest) {
    return listMyAvailability(requireTenant(req), requireUserId(req));
  }

  @Get('psychologist/:psychologistId')
  listByPsychologist(
    @Req() req: AuthenticatedRequest,
    @Param('psychologistId') psychologistId: string
  ) {
    return listAvailabilityByPsychologist(requireTenant(req), psychologistId);
  }

  @Post()
  @HttpCode(201)
  @Roles('PSYCHOLOGIST', 'ADMIN')
  create(
    @Req() req: AuthenticatedRequest,
    @Body(new ZodValidationPipe(createAvailabilitySchema)) body: CreateAvailabilityInput
  ) {
    if (!req.user) throw new AppError(401, 'Não autenticado.');
    return createAvailability(requireTenant(req), requireUserId(req), req.user.role, body);
  }

  @Patch(':id')
  @Roles('PSYCHOLOGIST', 'ADMIN')
  update(
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(updateAvailabilitySchema)) body: UpdateAvailabilityInput
  ) {
    if (!req.user) throw new AppError(401, 'Não autenticado.');
    return updateAvailability(requireTenant(req), requireUserId(req), req.user.role, id, body);
  }

  @Delete(':id')
  @Roles('PSYCHOLOGIST', 'ADMIN')
  remove(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    if (!req.user) throw new AppError(401, 'Não autenticado.');
    return removeAvailability(requireTenant(req), requireUserId(req), req.user.role, id);
  }
}
