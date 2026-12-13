import { Controller, Get, Param, Patch, Req, UseGuards } from '@nestjs/common';
import type { AuthenticatedRequest } from '../../common/types/authenticated-request';
import { requireTenant, requireUserId } from '../../common/http/request-context';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import {
  listNotificationsForUser,
  markAllNotificationsRead,
  markNotificationRead,
} from './service';

/**
 * Rotas `/notifications/me/*` (formato do MVP) e os aliases da doc v2.0
 * (`GET /notifications`, `PATCH /notifications/read-all`, `PATCH /notifications/:id/read`).
 */
@Controller('notifications')
@UseGuards(JwtAuthGuard)
export class NotificationsController {
  @Get('me')
  listMine(@Req() req: AuthenticatedRequest) {
    return listNotificationsForUser(requireTenant(req), requireUserId(req));
  }

  @Get()
  list(@Req() req: AuthenticatedRequest) {
    return listNotificationsForUser(requireTenant(req), requireUserId(req));
  }

  @Patch('me/read-all')
  markAllRead(@Req() req: AuthenticatedRequest) {
    return markAllNotificationsRead(requireTenant(req), requireUserId(req));
  }

  @Patch('read-all')
  markAllReadAlias(@Req() req: AuthenticatedRequest) {
    return markAllNotificationsRead(requireTenant(req), requireUserId(req));
  }

  @Patch(':id/read')
  markRead(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    return markNotificationRead(requireTenant(req), requireUserId(req), id);
  }
}
