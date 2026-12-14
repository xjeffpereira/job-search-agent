import { z } from 'zod';

export const APPLICATION_STATUS_VALUES = [
  'DRAFT',
  'PENDING_REVIEW',
  'APPROVED',
  'PROCESSING',
  'SUBMITTED',
  'FAILED',
  'NEEDS_ACTION',
  'CANCELLED',
  'REJECTED',
] as const;

export const APPLICATION_OUTCOME_VALUES = [
  'NONE',
  'INTERVIEW',
  'OFFER',
  'REJECTED_BY_COMPANY',
  'WITHDRAWN',
] as const;

export const EXECUTION_MODE_VALUES = ['API', 'BROWSER_ASSISTED', 'MANUAL'] as const;

export const applicationQuestionInputSchema = z.object({
  key: z.string().trim().min(1).max(120),
  label: z.string().trim().min(1).max(500),
  required: z.boolean().default(false),
  answerText: z.string().max(5000).nullable().optional(),
});

export const createApplicationSchema = z.object({
  jobId: z.string().uuid('ID de vaga inválido'),
  resumeId: z.string().uuid('ID de currículo inválido').optional(),
  executionMode: z.enum(EXECUTION_MODE_VALUES).optional(),
  questions: z.array(applicationQuestionInputSchema).max(50).optional(),
});

export const updateApplicationResponseItemSchema = z.object({
  questionKey: z.string().trim().min(1).max(120),
  questionLabel: z.string().trim().min(1).max(500).optional(),
  answerText: z.string().max(5000).nullable(),
  isRequired: z.boolean().optional(),
});

export const updateApplicationSchema = z.object({
  resumeId: z.string().uuid('ID de currículo inválido').optional(),
  coverLetter: z.string().max(12000).nullable().optional(),
  executionMode: z.enum(EXECUTION_MODE_VALUES).optional(),
  responses: z.array(updateApplicationResponseItemSchema).max(50).optional(),
});

export const approveApplicationSchema = z.object({
  confirmReview: z.literal(true, {
    errorMap: () => ({ message: 'Confirmação explícita de revisão é obrigatória (RN006)' }),
  }),
});

export const rejectApplicationSchema = z.object({
  reason: z.string().trim().max(1000).optional(),
});

export const updateOutcomeSchema = z.object({
  outcomeStatus: z.enum(APPLICATION_OUTCOME_VALUES),
  note: z.string().trim().max(1000).optional(),
});

export const completeAssistedSchema = z.object({
  submissionConfirmationRef: z.string().trim().min(1).max(300),
  note: z.string().trim().max(1000).optional(),
});

export const updateAutomationConfigSchema = z.object({
  automationEnabled: z.boolean().optional(),
  isPaused: z.boolean().optional(),
  defaultMode: z.enum(EXECUTION_MODE_VALUES).optional(),
  maxApplicationsPerDay: z.coerce.number().int().min(1).max(50).optional(),
});

export const listApplicationsQuerySchema = z.object({
  status: z.enum(APPLICATION_STATUS_VALUES).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export type CreateApplicationInput = z.infer<typeof createApplicationSchema>;
export type UpdateApplicationInput = z.infer<typeof updateApplicationSchema>;
export type ApproveApplicationInput = z.infer<typeof approveApplicationSchema>;
export type RejectApplicationInput = z.infer<typeof rejectApplicationSchema>;
export type UpdateOutcomeInput = z.infer<typeof updateOutcomeSchema>;
export type CompleteAssistedInput = z.infer<typeof completeAssistedSchema>;
export type UpdateAutomationConfigInput = z.infer<typeof updateAutomationConfigSchema>;
export type ListApplicationsQuery = z.infer<typeof listApplicationsQuerySchema>;
