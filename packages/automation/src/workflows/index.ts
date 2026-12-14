import type { ApplicationStatus } from '@job-search/shared';

export interface PreSubmissionGuardInput {
  status: ApplicationStatus;
  approvedContentHash: string | null;
  currentContentHash: string;
  jobAvailable: boolean;
  missingFields: string[];
  hasActiveDuplicate: boolean;
  automationPaused: boolean;
}

export interface PreSubmissionGuardResult {
  allowed: boolean;
  reasons: string[];
}

export function validatePreSubmissionGuards(
  input: PreSubmissionGuardInput,
): PreSubmissionGuardResult {
  const reasons: string[] = [];

  if (input.automationPaused) {
    reasons.push('Automação pausada pelo usuário (RN015).');
  }
  if (input.status !== 'APPROVED') {
    reasons.push('Candidatura sem aprovação explícita vigente (RN006).');
  }
  if (!input.approvedContentHash || input.approvedContentHash !== input.currentContentHash) {
    reasons.push('Hash do snapshot divergente do conteúdo revisado (RN007).');
  }
  if (!input.jobAvailable) {
    reasons.push('Vaga expirada ou indisponível para envio (RN013).');
  }
  if (input.missingFields.length > 0) {
    reasons.push(`Campos obrigatórios pendentes: ${input.missingFields.join(', ')} (RN008).`);
  }
  if (input.hasActiveDuplicate) {
    reasons.push('Já existe candidatura ativa para esta oportunidade (RN001).');
  }

  return {
    allowed: reasons.length === 0,
    reasons,
  };
}
