import { z } from 'zod';

export const createTenantSchema = z.object({
  name: z.string().trim().min(2).max(120),
  slug: z
    .string()
    .min(2)
    .max(60)
    .regex(/^[a-z0-9-]+$/, 'slug deve conter apenas minúsculas, números e hífen'),
});

export type CreateTenantInput = z.infer<typeof createTenantSchema>;
