import { z } from 'zod';

export const AccessRuleSchema = z.object({
  mode: z.enum(['all', 'hidden', 'selected']).default('all'),
  accounts: z.array(z.string().min(1)).default([])
});

export const PaginationQuerySchema = z.object({
  q: z.string().trim().optional(),
  limit: z.coerce.number().int().min(1).max(200).default(60),
  offset: z.coerce.number().int().min(0).default(0)
});

export const DiceRollRequestSchema = z.object({
  formula: z.string().trim().min(1).max(120),
  label: z.string().trim().max(120).optional(),
  secret: z.boolean().optional()
});
