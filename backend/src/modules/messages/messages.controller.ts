import { Body, Controller, Get, HttpCode, Param, Patch, Post, Req, UseGuards } from '@nestjs/common';
import type { AuthenticatedRequest } from '../../common/types/authenticated-request';
import { requireTenant, requireUserId } from '../../common/http/request-context';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import {
  listContacts,
  listMessagesForUser,
  listSentMessages,
  markMessageRead,
  sendMessage,
} from './service';
import { sendMessageSchema, type SendMessageInput } from './schemas';

/**
 * Mensagens administrativas entre paciente e psicólogo (RF-011, RNE-020).
 * As conversas no formato da doc v2.0 (`/conversations`) ficam para a etapa 4.
 */
@Controller('messages')
@UseGuards(JwtAuthGuard)
export class MessagesController {
  @Get()
  list(@Req() req: AuthenticatedRequest) {
    return listMessagesForUser(requireTenant(req), requireUserId(req));
  }

  @Get('me')
  listMe(@Req() req: AuthenticatedRequest) {
    return listMessagesForUser(requireTenant(req), requireUserId(req));
  }

  @Get('sent')
  listSent(@Req() req: AuthenticatedRequest) {
    return listSentMessages(requireTenant(req), requireUserId(req));
  }

  @Get('contacts')
  contacts(@Req() req: AuthenticatedRequest) {
    return listContacts(requireTenant(req), requireUserId(req), req.user?.role ?? '');
  }

  @Post()
  @HttpCode(201)
  create(
    @Req() req: AuthenticatedRequest,
    @Body(new ZodValidationPipe(sendMessageSchema)) body: SendMessageInput
  ) {
    return sendMessage(requireTenant(req), requireUserId(req), body);
  }

  @Patch(':id/read')
  markRead(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    return markMessageRead(requireTenant(req), requireUserId(req), id);
  }
}
