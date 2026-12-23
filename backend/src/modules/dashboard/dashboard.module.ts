import { Controller, Get, Module, Req, UseGuards } from '@nestjs/common';
import type { AuthenticatedRequest } from '../../common/types/authenticated-request';
import { requireTenant, requireUserId } from '../../common/http/request-context';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { psychologistDashboard } from './service';

@Controller('dashboard')
@UseGuards(JwtAuthGuard, RolesGuard)
export class DashboardController {
  @Get('psychologist')
  @Roles('PSYCHOLOGIST')
  psychologist(@Req() req: AuthenticatedRequest) {
    return psychologistDashboard(requireTenant(req), requireUserId(req));
  }
}

@Module({ controllers: [DashboardController] })
export class DashboardModule {}
