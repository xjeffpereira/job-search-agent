import type {
  ContractType,
  SeniorityLevel,
  WorkModality,
} from '@job-search/shared';
import type { NormalizedJobPayload, NormalizedSearchCriteria } from './contracts';

export function stripHtml(raw: string): string {
  return raw
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/\s+/g, ' ')
    .trim();
}

export function inferModality(text: string): WorkModality | null {
  const lower = text.toLowerCase();
  if (/\b(remoto|remote|home\s*office|teletrabalho|anywhere)\b/.test(lower)) {
    return 'REMOTE';
  }
  if (/\b(h[íi]brido|hybrid)\b/.test(lower)) {
    return 'HYBRID';
  }
  if (/\b(presencial|on-?site|onsite)\b/.test(lower)) {
    return 'ONSITE';
  }
  return null;
}

export function inferContractType(text: string): ContractType | null {
  const lower = text.toLowerCase();
  if (/\bclt\b/.test(lower)) {
    return 'CLT';
  }
  if (/\bpj\b/.test(lower)) {
    return 'PJ';
  }
  if (/\b(freelance|tempor[áa]rio)\b/.test(lower)) {
    return 'FREELANCE';
  }
  return null;
}

export function inferSeniority(text: string): SeniorityLevel | null {
  const lower = text.toLowerCase();
  if (/\b(j[úu]nior|jr)\b/.test(lower)) {
    return 'JUNIOR';
  }
  if (/\b(pleno|mid-?level|mid)\b/.test(lower)) {
    return 'PLENO';
  }
  if (/\b(s[êe]nior|sr|staff|principal)\b/.test(lower)) {
    return 'SENIOR';
  }
  if (/\b(especialista|specialist)\b/.test(lower)) {
    return 'SPECIALIST';
  }
  return null;
}

export function isSafeHttpUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function matchesSearchCriteria(
  job: NormalizedJobPayload,
  criteria: NormalizedSearchCriteria,
): boolean {
  const haystack = `${job.title} ${job.description} ${job.location ?? ''}`.toLowerCase();

  if (
    criteria.excludedKeywords &&
    criteria.excludedKeywords.some((kw) => haystack.includes(kw.toLowerCase()))
  ) {
    return false;
  }

  if (criteria.roles.length > 0) {
    const roleMatch = criteria.roles.some((role) =>
      haystack.includes(role.toLowerCase()),
    );
    if (!roleMatch) {
      return false;
    }
  }

  return true;
}
