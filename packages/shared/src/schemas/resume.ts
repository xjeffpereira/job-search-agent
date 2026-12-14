import { z } from 'zod';
import { CONTRACT_TYPES, SENIORITY_LEVELS, WORK_MODALITIES } from './auth';

export const parsedExperienceSchema = z.object({
  company: z.string().trim().min(1),
  role: z.string().trim().min(1),
  startDate: z.string().trim().nullable().default(null),
  endDate: z.string().trim().nullable().default(null),
  isCurrent: z.boolean().default(false),
  description: z.string().trim().nullable().default(null),
});

export const parsedSkillSchema = z.object({
  name: z.string().trim().min(1),
  category: z.enum(['TECHNICAL', 'BEHAVIORAL', 'LANGUAGE', 'TOOL']).default('TECHNICAL'),
  level: z.string().trim().nullable().default(null),
});

export const parsedEducationSchema = z.object({
  institution: z.string().trim().min(1),
  degree: z.string().trim().nullable().default(null),
  fieldOfStudy: z.string().trim().nullable().default(null),
  startDate: z.string().trim().nullable().default(null),
  endDate: z.string().trim().nullable().default(null),
});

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
    { message: 'credentialUrl deve usar protocolo http:// ou https://' },
  );

export const parsedCertificationSchema = z.object({
  name: z.string().trim().min(1),
  issuer: z.string().trim().nullable().default(null),
  issuedAt: z.string().trim().nullable().default(null),
  expiresAt: z.string().trim().nullable().default(null),
  credentialUrl: safeHttpUrlSchema.nullable().default(null),
});

export const parsedLanguageSchema = z.object({
  name: z.string().trim().min(1),
  level: z.string().trim().nullable().default(null),
});

export const parsedPreferencesSchema = z.object({
  desiredRoles: z.array(z.string().trim().min(1)).default([]),
  seniorityHints: z.array(z.enum(SENIORITY_LEVELS)).default([]),
  workModalities: z.array(z.enum(WORK_MODALITIES)).default([]),
  contractTypes: z.array(z.enum(CONTRACT_TYPES)).default([]),
});

export const parsedResumeSchema = z.object({
  headline: z.string().trim().nullable().default(null),
  summary: z.string().trim().nullable().default(null),
  location: z.string().trim().nullable().default(null),
  experiences: z.array(parsedExperienceSchema).default([]),
  skills: z.array(parsedSkillSchema).default([]),
  education: z.array(parsedEducationSchema).default([]),
  certifications: z.array(parsedCertificationSchema).default([]),
  languages: z.array(parsedLanguageSchema).default([]),
  preferences: parsedPreferencesSchema.default({
    desiredRoles: [],
    seniorityHints: [],
    workModalities: [],
    contractTypes: [],
  }),
});

export type ParsedResume = z.infer<typeof parsedResumeSchema>;

export const updateExtractedResumeSchema = z.object({
  parsedData: parsedResumeSchema,
});
export type UpdateExtractedResumeInput = z.infer<typeof updateExtractedResumeSchema>;

export const confirmResumeSchema = z.object({
  parsedData: parsedResumeSchema.optional(),
});
export type ConfirmResumeInput = z.infer<typeof confirmResumeSchema>;
