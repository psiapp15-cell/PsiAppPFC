import { z } from 'zod';

export const createRecordSchema = z.object({
  content: z
    .string()
    .trim()
    .min(1, 'Escreva o registro.')
    .max(10_000, 'O registro pode ter no máximo 10.000 caracteres.'),
  // Presente = adendo ao registro indicado (correção ou complemento).
  addendumOfId: z.string().min(1).optional(),
});

export type CreateRecordInput = z.infer<typeof createRecordSchema>;
