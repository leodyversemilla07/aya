import { z } from 'zod';

export const escalationChannelCreateSchema = z.object({
  name: z.string().trim().min(1).max(80),
  webhookUrl: z.string().trim().url('Must be a valid URL').max(2048),
  webhookSecret: z.string().trim().min(16).max(200).optional(),
});

export const escalationChannelUpdateSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  webhookUrl: z.string().trim().url('Must be a valid URL').max(2048).optional(),
  webhookSecret: z.string().trim().min(16).max(200).nullable().optional(),
  enabled: z.boolean().optional(),
});

export const escalationPolicyCreateSchema = z.object({
  name: z.string().trim().min(1).max(80),
  alertType: z.enum(['all', 'bench', 'contract', 'performance']).default('all'),
  minSeverity: z.enum(['low', 'medium', 'high']).default('medium'),
  escalateAfterMinutes: z.coerce.number().int().min(5).max(10080).default(60),
  repeatMinutes: z.coerce.number().int().min(0).max(10080).default(0),
  enabled: z.boolean().default(true),
  channelIds: z.array(z.string().trim().min(1)).min(1).max(20),
});

export const escalationPolicyUpdateSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  alertType: z.enum(['all', 'bench', 'contract', 'performance']).optional(),
  minSeverity: z.enum(['low', 'medium', 'high']).optional(),
  escalateAfterMinutes: z.coerce.number().int().min(5).max(10080).optional(),
  repeatMinutes: z.coerce.number().int().min(0).max(10080).optional(),
  enabled: z.boolean().optional(),
  channelIds: z.array(z.string().trim().min(1)).min(1).max(20).optional(),
});

export type EscalationChannelCreateInput = z.infer<typeof escalationChannelCreateSchema>;
export type EscalationChannelUpdateInput = z.infer<typeof escalationChannelUpdateSchema>;
export type EscalationPolicyCreateInput = z.infer<typeof escalationPolicyCreateSchema>;
export type EscalationPolicyUpdateInput = z.infer<typeof escalationPolicyUpdateSchema>;
