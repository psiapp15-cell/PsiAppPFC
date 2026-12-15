import { z } from 'zod';

export const endBondSchema = z.object({
  reason: z.string().trim().max(500).optional(),
});

export type EndBondInput = z.infer<typeof endBondSchema>;
