'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AppShell } from '../../components/app-shell';
import {
  Badge,
  Card,
  EmptyState,
  ErrorState,
  LoadingState,
} from '../../components/ui';
import { ApiError, apiRequest } from '../../services/api';

interface ApplicationListItem {
  id: string;
  status: string;
  outcomeStatus: string;
  executionMode: string;
  resumeVersion: number;
  missingFields: string[];
  updatedAt: string;
  job: {
    title: string;
    company: string;
    analyses?: Array<{ score: number }>;
  };
}

function statusTone(status: string) {
  if (status === 'SUBMITTED' || status === 'APPROVED') return 'emerald' as const;
  if (status === 'PENDING_REVIEW') return 'sky' as const;
  if (status === 'NEEDS_ACTION') return 'amber' as const;
  if (status === 'FAILED' || status === 'REJECTED') return 'rose' as const;
  return 'slate' as const;
}

export default function ApplicationsPage() {
  const router = useRouter();
  const [items, setItems] = useState<ApplicationListItem[]>([]);
  const [statusFilter, setStatusFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadApplications = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = statusFilter ? `?status=${statusFilter}&limit=50` : '?limit=50';
      const res = await apiRequest<{ items: ApplicationListItem[] }>(
        `/applications${qs}`,
      );
      setItems(res.items);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        router.push('/login');
        return;
      }
      setError(
        err instanceof ApiError
          ? err.message
          : 'Erro ao carregar candidaturas',
      );
    } finally {
      setLoading(false);
    }
  }, [router, statusFilter]);

  useEffect(() => {
    void loadApplications();
  }, [loadApplications]);

  async function handleOutcomeChange(id: string, outcomeStatus: string) {
    setError(null);
    try {
      await apiRequest(`/applications/${id}/outcome`, {
        method: 'PATCH',
        body: JSON.stringify({ outcomeStatus }),
      });
      await loadApplications();
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : 'Erro ao atualizar desfecho',
      );
    }
  }

  return (
    <AppShell
      title="Candidaturas"
      subtitle="Acompanhe rascunhos, revisões pendentes, aprovações e envios."
      actions={
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-200"
        >
          <option value="">Todos os status</option>
          <option value="PENDING_REVIEW">PENDING_REVIEW</option>
          <option value="APPROVED">APPROVED</option>
          <option value="NEEDS_ACTION">NEEDS_ACTION</option>
          <option value="SUBMITTED">SUBMITTED</option>
          <option value="FAILED">FAILED</option>
          <option value="REJECTED">REJECTED</option>
          <option value="CANCELLED">CANCELLED</option>
        </select>
      }
    >
      <div className="space-y-4">
        {loading && <LoadingState />}
        {error && (
          <ErrorState message={error} onRetry={() => void loadApplications()} />
        )}

        {!loading && !error && items.length === 0 && (
          <EmptyState
            title="Nenhuma candidatura registrada"
            description="Abra uma vaga compatível e clique em Preparar candidatura."
          />
        )}

        {!loading && !error && items.length > 0 && (
          <div className="grid gap-3">
            {items.map((item) => {
              const score = item.job.analyses?.[0]?.score;
              return (
                <Card
                  key={item.id}
                  className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div>
                    <Link
                      href={`/applications/${item.id}`}
                      className="text-base font-semibold text-white hover:text-emerald-400"
                    >
                      {item.job.title} — {item.job.company}
                    </Link>
                    <p className="text-xs text-slate-400">
                      Currículo v{item.resumeVersion} • Modo {item.executionMode}
                      {score !== undefined ? ` • Score ${score}%` : ''}
                      {item.missingFields.length > 0
                        ? ` • Pendências: ${item.missingFields.join(', ')}`
                        : ''}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone={statusTone(item.status)}>{item.status}</Badge>
                    {item.status === 'SUBMITTED' && (
                      <select
                        value={item.outcomeStatus}
                        onChange={(e) =>
                          void handleOutcomeChange(item.id, e.target.value)
                        }
                        className="rounded-md border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-slate-200"
                      >
                        <option value="NONE">Sem retorno</option>
                        <option value="INTERVIEW">Entrevista</option>
                        <option value="OFFER">Proposta</option>
                        <option value="REJECTED_BY_COMPANY">Recusada</option>
                        <option value="WITHDRAWN">Desistência</option>
                      </select>
                    )}
                    <Link
                      href={`/applications/${item.id}`}
                      className="rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500"
                    >
                      Revisar / Aprovar
                    </Link>
                  </div>
                </Card>
              );
            })}
          </div>
        )}
      </div>
    </AppShell>
  );
}
