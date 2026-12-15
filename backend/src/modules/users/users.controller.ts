import { Controller, Get, Param, Req, UseGuards } from '@nestjs/common';
import type { AuthenticatedRequest } from '../../common/types/authenticated-request';
import { requireTenant, requireUserId } from '../../common/http/request-context';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { AppError } from '../../shared/errors/AppError';
import { Throttle } from '@nestjs/throttler';
import { exportMyData, getCurrentUser, getUserById, listUsers } from './service';

@Controller('users')
@UseGuards(JwtAuthGuard, RolesGuard)
export class UsersController {
  // Antes qualquer usuário autenticado listava nome e e-mail de todo o tenant.
  @Get()
  @Roles('ADMIN')
  list(@Req() req: AuthenticatedRequest) {
    return listUsers(requireTenant(req));
  }

  @Get('me')
  me(@Req() req: AuthenticatedRequest) {
    return getCurrentUser(requireTenant(req), requireUserId(req));
  }

  /** LGPD: cópia dos próprios dados (consulta pesada: limite baixo). */
  @Get('me/export')
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  exportMine(@Req() req: AuthenticatedRequest) {
    return exportMyData(requireTenant(req), requireUserId(req));
  }

  @Get(':id')
  getById(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    const userId = requireUserId(req);
    if (req.user?.role !== 'ADMIN' && id !== userId) {
      throw new AppError(404, 'Usuário não encontrado.');
    }
    return getUserById(requireTenant(req), id);
  }
}
