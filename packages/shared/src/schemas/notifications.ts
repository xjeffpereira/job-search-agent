import { z } from 'zod';

export const NOTIFICATION_TYPES = [
  'NEW_COMPATIBLE_JOB',
  'PENDING_APPROVAL',
  'APPLICATION_APPROVED',
  'APPLICATION_SUBMITTED',
  'APPLICATION_FAILED',
  'NEEDS_ACTION',
  'INTEGRATION_ERROR',
  'DAILY_SUMMARY',
] as const;

export type NotificationEventType = (typeof NOTIFICATION_TYPES)[number];

export const listNotificationsQuerySchema = z.object({
  unreadOnly: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const updateNotificationConfigSchema = z.object({
  emailEnabled: z.boolean().optional(),
  dashboardEnabled: z.boolean().optional(),
  notifyNewCompatibleJob: z.boolean().optional(),
  notifyPendingApproval: z.boolean().optional(),
  notifySubmissionResult: z.boolean().optional(),
  notifyNeedsAction: z.boolean().optional(),
  dailySummaryHour: z.coerce.number().int().min(0).max(23).optional(),
  timezone: z
    .string()
    .trim()
    .min(1)
    .max(64)
    .refine(
      (tz) => {
        try {
          Intl.DateTimeFormat(undefined, { timeZone: tz });
          return true;
        } catch {
          return false;
        }
      },
      { message: 'Fuso horário IANA inválido' },
    )
    .optional(),
});

export type ListNotificationsQuery = z.infer<typeof listNotificationsQuerySchema>;
export type UpdateNotificationConfigInput = z.infer<
  typeof updateNotificationConfigSchema
>;
