import { z } from 'zod';
import { CONTRACT_TYPES, SENIORITY_LEVELS, WORK_MODALITIES } from './auth';

const safeHttpUrlSchema = z
  .string()
  .trim()
  .refine(
    (val) => {
      try {
        const parsed = new URL(val);
        return parsed.protocol === 'http:' || parsed.protocol === 'https:';
      } catch {
        return false;
      }
    },
    { message: 'URL deve usar protocolo http:// ou https://' },
  );

export const manualJobIngestSchema = z
  .object({
    sourceId: z.string().uuid().optional(),
    url: safeHttpUrlSchema,
    title: z.string().trim().min(2).max(200),
    company: z.string().trim().min(1).max(160),
    description: z.string().trim().min(10).max(50000),
    modality: z.enum(WORK_MODALITIES).nullable().optional(),
    contractType: z.enum(CONTRACT_TYPES).nullable().optional(),
    seniority: z.enum(SENIORITY_LEVELS).nullable().optional(),
    location: z.string().trim().max(120).nullable().optional(),
    salaryMin: z.number().int().min(0).nullable().optional(),
    salaryMax: z.number().int().min(0).nullable().optional(),
    expiresAt: z.string().datetime().nullable().optional(),
  })
  .refine(
    (data) =>
      data.salaryMin == null ||
      data.salaryMax == null ||
      data.salaryMin <= data.salaryMax,
    {
      message: 'salaryMin não pode ser maior que salaryMax',
      path: ['salaryMax'],
    },
  );
export type ManualJobIngestInput = z.infer<typeof manualJobIngestSchema>;

export const listJobsQuerySchema = z.object({
  status: z.enum(['NEW', 'ANALYZED', 'DISCARDED', 'EXPIRED']).optional(),
  modality: z.enum(WORK_MODALITIES).optional(),
  sourceId: z.string().uuid().optional(),
  search: z.string().trim().max(120).optional(),
  includeDuplicates: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});
export type ListJobsQuery = z.infer<typeof listJobsQuerySchema>;

export const updateJobStatusSchema = z.object({
  status: z.enum(['NEW', 'ANALYZED', 'DISCARDED', 'EXPIRED']),
});
export type UpdateJobStatusInput = z.infer<typeof updateJobStatusSchema>;

const emailAlertBaseShape = {
  from: z.string().trim().max(320).optional(),
  subject: z.string().trim().max(500).optional(),
  html: z.string().max(500000).optional(),
  text: z.string().max(250000).optional(),
};

export const emailAlertIngestSchema = z
  .object(emailAlertBaseShape)
  .refine((data) => Boolean(data.html?.trim() || data.text?.trim()), {
    message: 'Informe html ou text do e-mail de alerta',
  });
export type EmailAlertIngestInput = z.infer<typeof emailAlertIngestSchema>;

export const emailAlertWebhookSchema = z
  .object({
    ...emailAlertBaseShape,
    userEmail: z.string().trim().email('E-mail do usuário inválido'),
  })
  .refine((data) => Boolean(data.html?.trim() || data.text?.trim()), {
    message: 'Informe html ou text do e-mail de alerta',
  });
export type EmailAlertWebhookInput = z.infer<typeof emailAlertWebhookSchema>;
