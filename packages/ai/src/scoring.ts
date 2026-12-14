import type { CompatibilityClassification } from '@job-search/shared';

export const NOMINAL_WEIGHTS = {
  experience: 30,
  skills: 25,
  seniority: 15,
  education: 10,
  modalityLocation: 10,
  compensation: 10,
} as const;

export interface WeightAvailability {
  salaryDisclosed: boolean;
  seniorityDisclosed?: boolean;
  educationRequired?: boolean;
  modalityDisclosed?: boolean;
}

export type AppliedWeights = Record<keyof typeof NOMINAL_WEIGHTS, number>;

/**
 * Redistributes weights proportionally when optional job criteria (such as salary)
 * are omitted in the job description, preventing unfair penalties.
 */
export function computeAppliedWeights(
  availability: WeightAvailability,
): AppliedWeights {
  const activeFlags: Record<keyof typeof NOMINAL_WEIGHTS, boolean> = {
    experience: true,
    skills: true,
    seniority: availability.seniorityDisclosed ?? true,
    education: availability.educationRequired ?? true,
    modalityLocation: availability.modalityDisclosed ?? true,
    compensation: availability.salaryDisclosed,
  };

  const activeTotal = (
    Object.keys(NOMINAL_WEIGHTS) as Array<keyof typeof NOMINAL_WEIGHTS>
  ).reduce((sum, key) => sum + (activeFlags[key] ? NOMINAL_WEIGHTS[key] : 0), 0);

  if (activeTotal <= 0) {
    return { ...NOMINAL_WEIGHTS };
  }

  const result = {} as AppliedWeights;
  for (const key of Object.keys(NOMINAL_WEIGHTS) as Array<
    keyof typeof NOMINAL_WEIGHTS
  >) {
    result[key] = activeFlags[key]
      ? Number(((NOMINAL_WEIGHTS[key] / activeTotal) * 100).toFixed(2))
      : 0;
  }

  return result;
}

export function classifyScore(score: number): CompatibilityClassification {
  if (score >= 85) {
    return 'HIGH';
  }
  if (score >= 75) {
    return 'INTERMEDIATE';
  }
  return 'LOW';
}

export function passesDeterministicPreFilter(
  job: {
    title: string;
    description: string;
    modality?: string | null;
  },
  criteria: {
    excludedKeywords?: string[];
    modalities?: string[];
  },
): { passed: boolean; reason?: string } {
  const haystack = `${job.title} ${job.description}`.toLowerCase();

  if (criteria.excludedKeywords && criteria.excludedKeywords.length > 0) {
    const matched = criteria.excludedKeywords.find((kw) =>
      haystack.includes(kw.toLowerCase()),
    );
    if (matched) {
      return {
        passed: false,
        reason: `Termo excluído encontrado: ${matched}`,
      };
    }
  }

  if (
    criteria.modalities &&
    criteria.modalities.length > 0 &&
    job.modality &&
    !criteria.modalities.includes(job.modality)
  ) {
    return {
      passed: false,
      reason: `Modalidade ${job.modality} fora das preferências configuradas`,
    };
  }

  return { passed: true };
}
