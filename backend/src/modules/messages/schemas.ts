import { z } from 'zod';

export const sendMessageSchema = z.object({
  recipientId: z.string().min(1),
  subject: z.string().trim().max(140).optional(),
  // RF-011: até 2.000 caracteres, sem anexos.
  body: z.string().trim().min(1, 'Escreva a mensagem.').max(2000),
});

export type SendMessageInput = z.infer<typeof sendMessageSchema>;
