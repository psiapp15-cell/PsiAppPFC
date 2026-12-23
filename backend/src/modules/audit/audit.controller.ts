import { Controller, Get, Header, Query, Req, UseGuards } from '@nestjs/common';
import type { AuthenticatedRequest } from '../../common/types/authenticated-request';
import { requireTenant } from '../../common/http/request-context';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { auditQuerySchema, exportAuditCsv, listAuditLogs, type AuditQuery } from './service';

@Controller('audit')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('ADMIN')
export class AuditController {
  @Get()
  list(@Req() req: AuthenticatedRequest, @Query(new ZodValidationPipe(auditQuerySchema)) query: AuditQuery) {
    return listAuditLogs(requireTenant(req), query);
  }

  @Get('export')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header('Content-Disposition', 'attachment; filename="auditoria.csv"')
  export(@Req() req: AuthenticatedRequest, @Query(new ZodValidationPipe(auditQuerySchema)) query: AuditQuery) {
    return exportAuditCsv(requireTenant(req), query);
  }
}
