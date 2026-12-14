import { z } from 'zod';

export const SENIORITY_LEVELS = ['JUNIOR', 'PLENO', 'SENIOR', 'SPECIALIST'] as const;
export type SeniorityLevel = (typeof SENIORITY_LEVELS)[number];

export const WORK_MODALITIES = ['REMOTE', 'HYBRID', 'ONSITE'] as const;
export type WorkModality = (typeof WORK_MODALITIES)[number];

export const CONTRACT_TYPES = ['CLT', 'PJ', 'FREELANCE', 'OTHER'] as const;
export type ContractType = (typeof CONTRACT_TYPES)[number];

const emailSchema = z.string().trim().toLowerCase().email('E-mail inválido');
const passwordSchema = z
  .string()
  .min(8, 'A senha deve ter pelo menos 8 caracteres')
  .max(128, 'A senha deve ter no máximo 128 caracteres');

export const registerSchema = z.object({
  name: z.string().trim().min(2, 'Nome deve ter pelo menos 2 caracteres').max(120),
  email: emailSchema,
  password: passwordSchema,
  acceptLgpdConsent: z.literal(true, {
    errorMap: () => ({ message: 'Consentimento LGPD obrigatório' }),
  }),
  acceptAiDisclosure: z.literal(true, {
    errorMap: () => ({ message: 'Ciência sobre uso de IA obrigatória' }),
  }),
});
export type RegisterInput = z.infer<typeof registerSchema>;

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, 'Senha obrigatória'),
});
export type LoginInput = z.infer<typeof loginSchema>;

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Senha atual obrigatória'),
  newPassword: passwordSchema,
});
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;

export const requestRecoverySchema = z.object({
  email: emailSchema,
});
export type RequestRecoveryInput = z.infer<typeof requestRecoverySchema>;

export const resetRecoverySchema = z.object({
  token: z.string().min(16, 'Token inválido'),
  newPassword: passwordSchema,
});
export type ResetRecoveryInput = z.infer<typeof resetRecoverySchema>;

export const updateUserProfileSchema = z.object({
  name: z.string().trim().min(2).max(120),
});
export type UpdateUserProfileInput = z.infer<typeof updateUserProfileSchema>;

export const updateProfessionalProfileSchema = z
  .object({
    headline: z.string().trim().max(200).nullable().optional(),
    summary: z.string().trim().max(4000).nullable().optional(),
    targetRoles: z.array(z.string().trim().min(1).max(100)).max(20).optional(),
    seniorityLevels: z.array(z.enum(SENIORITY_LEVELS)).optional(),
    workModalities: z.array(z.enum(WORK_MODALITIES)).optional(),
    contractTypes: z.array(z.enum(CONTRACT_TYPES)).optional(),
    salaryMin: z.number().int().min(0).nullable().optional(),
    salaryMax: z.number().int().min(0).nullable().optional(),
    currency: z.string().trim().length(3).optional(),
    location: z.string().trim().max(120).nullable().optional(),
    languages: z
      .array(
        z.object({
          name: z.string().trim().min(1),
          level: z.string().trim().min(1),
        }),
      )
      .optional(),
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
export type UpdateProfessionalProfileInput = z.infer<
  typeof updateProfessionalProfileSchema
>;

export const publicUserSchema = z.object({
  id: z.string().uuid(),
  email: z.string().email(),
  name: z.string(),
  lgpdConsentAt: z.string().datetime().nullable(),
  aiDataDisclosureAcceptedAt: z.string().datetime().nullable(),
  createdAt: z.string().datetime(),
});
export type PublicUser = z.infer<typeof publicUserSchema>;
