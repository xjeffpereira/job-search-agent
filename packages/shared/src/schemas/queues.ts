import { z } from 'zod';

export const QUEUE_NAMES = {
  JOB_SEARCH: 'job-search',
  JOB_ANALYSIS: 'job-analysis',
  APPLICATION_PREPARE: 'application-prepare',
  APPLICATION_SUBMIT: 'application-submit',
  NOTIFICATIONS: 'notifications',
  DAILY_SUMMARY: 'daily-summary',
} as const;

export type QueueName = (typeof QUEUE_NAMES)[keyof typeof QUEUE_NAMES];

export const searchJobPayloadSchema = z.object({
  searchConfigId: z.string().uuid(),
  userId: z.string().uuid(),
  trigger: z.enum(['MANUAL', 'SCHEDULED']),
  sourceIds: z.array(z.string().uuid()).optional(),
  requestedAt: z.string().datetime(),
});

export type SearchJobPayload = z.infer<typeof searchJobPayloadSchema>;
