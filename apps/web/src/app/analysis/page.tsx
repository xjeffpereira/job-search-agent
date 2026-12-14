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

interface AnalysisItem {
  id: string;
  jobId: string;
  resumeVersion: number;
  model: string;
  score: number;
  classification: string;
  mandatoryRequirementsMet: boolean;
  explanation: string;
  createdAt: string;
  job?: {
    id: string;
    title: string;
    company: string;
  };
}

export default function AnalysisPage() {
  const router = useRouter();
  const [items, setItems] = useState<AnalysisItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadAnalysis = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<AnalysisItem[]>('/analysis');
      setItems(Array.isArray(res) ? res : []);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        router.push('/login');
        return;
      }
      setError(
        err instanceof ApiError ? err.message : 'Erro ao carregar análises',
      );
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    void loadAnalysis();
  }, [loadAnalysis]);

  return (
    <AppShell
      title="Análises IA"
      subtitle="Compatibilidade ponderada vinculada à versão do currículo ativo (RN003)."
    >
      <div className="space-y-4">
        {loading && <LoadingState />}
        {error && <ErrorState message={error} onRetry={() => void loadAnalysis()} />}

        {!loading && !error && items.length === 0 && (
          <EmptyState
            title="Nenhuma análise realizada"
            description="Abra uma vaga e clique em Analisar com Gemini para gerar a pontuação."
          />
        )}

        {!loading && !error && items.length > 0 && (
          <div className="grid gap-4">
            {items.map((item) => (
              <Card key={item.id} className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <Link
                      href={`/jobs/${item.jobId}`}
                      className="text-base font-semibold text-white hover:text-emerald-400"
                    >
                      {item.job?.title ?? 'Vaga'} — {item.job?.company ?? ''}
                    </Link>
                    <p className="text-xs text-slate-400">
                      Currículo v{item.resumeVersion} • Modelo {item.model} •{' '}
                      {new Date(item.createdAt).toLocaleString('pt-BR')}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge tone={item.score >= 75 ? 'emerald' : 'amber'}>
                      {item.score}% • {item.classification}
                    </Badge>
                    {!item.mandatoryRequirementsMet && (
                      <Badge tone="rose">Requisito impeditivo</Badge>
                    )}
                  </div>
                </div>
                <p className="text-sm text-slate-300">{item.explanation}</p>
              </Card>
            ))}
          </div>
        )}
      </div>
    </AppShell>
  );
}
