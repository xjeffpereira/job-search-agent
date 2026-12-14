import { z } from 'zod';
import { EXECUTION_MODES } from '../types/domain';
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

const searchConfigBaseShape = {
  name: z.string().trim().min(2, 'Nome deve ter pelo menos 2 caracteres').max(100),
  roles: z.array(z.string().trim().min(1).max(100)).min(1, 'Informe pelo menos 1 cargo').max(20),
  keywords: z.array(z.string().trim().min(1).max(80)).max(30).default([]),
  excludedKeywords: z.array(z.string().trim().min(1).max(80)).max(30).default([]),
  seniorities: z.array(z.enum(SENIORITY_LEVELS)).default([]),
  modalities: z.array(z.enum(WORK_MODALITIES)).default([]),
  contractTypes: z.array(z.enum(CONTRACT_TYPES)).default([]),
  salaryMin: z.number().int().min(0).nullable().optional(),
  salaryMax: z.number().int().min(0).nullable().optional(),
  location: z.string().trim().max(120).nullable().optional(),
  language: z.string().trim().min(2).max(50).default('Português'),
  minCompatibilityScore: z.number().int().min(0).max(100).default(75),
  intervalMinutes: z.number().int().min(15).max(10080).default(120),
  isActive: z.boolean().default(true),
  isPaused: z.boolean().default(false),
};

export const createSearchConfigSchema = z
  .object(searchConfigBaseShape)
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
export type CreateSearchConfigInput = z.infer<typeof createSearchConfigSchema>;

export const updateSearchConfigSchema = z
  .object({
    name: searchConfigBaseShape.name.optional(),
    roles: searchConfigBaseShape.roles.optional(),
    keywords: z.array(z.string().trim().min(1).max(80)).max(30).optional(),
    excludedKeywords: z.array(z.string().trim().min(1).max(80)).max(30).optional(),
    seniorities: z.array(z.enum(SENIORITY_LEVELS)).optional(),
    modalities: z.array(z.enum(WORK_MODALITIES)).optional(),
    contractTypes: z.array(z.enum(CONTRACT_TYPES)).optional(),
    salaryMin: searchConfigBaseShape.salaryMin,
    salaryMax: searchConfigBaseShape.salaryMax,
    location: searchConfigBaseShape.location,
    language: z.string().trim().min(2).max(50).optional(),
    minCompatibilityScore: z.number().int().min(0).max(100).optional(),
    intervalMinutes: z.number().int().min(15).max(10080).optional(),
    isActive: z.boolean().optional(),
    isPaused: z.boolean().optional(),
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
export type UpdateSearchConfigInput = z.infer<typeof updateSearchConfigSchema>;

export const careerSiteSourceConfigSchema = z.object({
  greenhouseBoards: z.array(z.string().trim().min(1).max(120)).max(30).default([]),
  leverSites: z.array(z.string().trim().min(1).max(120)).max(30).default([]),
  ashbyBoards: z.array(z.string().trim().min(1).max(120)).max(30).default([]),
  workableAccounts: z.array(z.string().trim().min(1).max(120)).max(30).default([]),
  rssFeeds: z.array(safeHttpUrlSchema).max(30).default([]),
});
export type CareerSiteSourceConfig = z.infer<typeof careerSiteSourceConfigSchema>;

export const updateJobSourceSchema = z.object({
  isEnabled: z.boolean().optional(),
  applyMode: z.enum(EXECUTION_MODES).optional(),
  configJson: z.record(z.unknown()).optional(),
});
export type UpdateJobSourceInput = z.infer<typeof updateJobSourceSchema>;

export const triggerManualSearchSchema = z.object({
  sourceIds: z.array(z.string().uuid()).max(20).optional(),
});
export type TriggerManualSearchInput = z.infer<typeof triggerManualSearchSchema>;
