'use client';

import { useCallback, useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { ArrowLeft, ExternalLink, Send, Sparkles, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { AppShell } from '../../../components/app-shell';
import {
  Badge,
  Card,
  ErrorState,
  LoadingState,
} from '../../../components/ui';
import { ApiError, apiRequest } from '../../../services/api';

interface JobDetail {
  id: string;
  title: string;
  company: string;
  url: string;
  description: string;
  modality: string | null;
  status: string;
  analyses?: Array<{
    id: string;
    score: number;
    classification: string;
    explanation: string;
    strengths: string[];
    gaps: string[];
  }>;
  applications?: Array<{
    id: string;
    status: string;
  }>;
}

export default function JobDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const [job, setJob] = useState<JobDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const loadJob = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<JobDetail>(`/jobs/${params.id}`);
      setJob(res);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        router.push('/login');
        return;
      }
      setError(err instanceof ApiError ? err.message : 'Erro ao carregar vaga');
    } finally {
      setLoading(false);
    }
  }, [params.id, router]);

  useEffect(() => {
    void loadJob();
  }, [loadJob]);

  async function handleAnalyze() {
    if (!job) return;
    setBusy(true);
    setNotice(null);
    try {
      await apiRequest(`/analysis/jobs/${job.id}`, { method: 'POST' });
      setNotice('Análise de compatibilidade concluída.');
      await loadJob();
    } catch (err) {
      setNotice(err instanceof ApiError ? err.message : 'Falha na análise');
    } finally {
      setBusy(false);
    }
  }

  async function handlePrepareApplication() {
    if (!job) return;
    setBusy(true);
    setNotice(null);
    try {
      const created = await apiRequest<{ id: string }>('/applications', {
        method: 'POST',
        body: JSON.stringify({ jobId: job.id }),
      });
      router.push(`/applications/${created.id}`);
    } catch (err) {
      setNotice(
        err instanceof ApiError ? err.message : 'Falha ao preparar candidatura',
      );
      setBusy(false);
    }
  }

  async function handleDiscardJob() {
    if (!job) return;
    setBusy(true);
    setNotice(null);
    try {
      await apiRequest(`/jobs/${job.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'DISCARDED' }),
      });
      setNotice('Vaga marcada como descartada.');
      await loadJob();
    } catch (err) {
      setNotice(
        err instanceof ApiError ? err.message : 'Falha ao descartar vaga',
      );
    } finally {
      setBusy(false);
    }
  }

  const latestAnalysis = job?.analyses?.[0];
  const activeApp = job?.applications?.find(
    (a) => a.status !== 'CANCELLED' && a.status !== 'REJECTED',
  );

  return (
    <AppShell
      title={job ? job.title : 'Detalhes da vaga'}
      subtitle={job ? `${job.company} • ${job.modality ?? 'Modalidade não informada'}` : undefined}
      actions={
        <Link
          href="/jobs"
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 px-3 py-2 text-xs text-slate-200 hover:bg-slate-800"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Voltar
        </Link>
      }
    >
      <div className="space-y-6">
        {notice && (
          <div className="rounded-lg border border-sky-800 bg-sky-950/50 px-4 py-2.5 text-xs text-sky-200">
            {notice}
          </div>
        )}
        {loading && <LoadingState />}
        {error && <ErrorState message={error} onRetry={() => void loadJob()} />}

        {job && (
          <>
            <Card className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <Badge tone="sky">{job.status}</Badge>
                <div className="flex flex-wrap gap-2">
                  <a
                    href={job.url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 px-3 py-2 text-xs text-slate-200 hover:bg-slate-800"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    Abrir vaga original
                  </a>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleAnalyze()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-700 bg-emerald-950/60 px-3 py-2 text-xs font-semibold text-emerald-300 hover:bg-emerald-900/60 disabled:opacity-50"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    Analisar com Gemini
                  </button>
                  {activeApp ? (
                    <Link
                      href={`/applications/${activeApp.id}`}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-500"
                    >
                      <Send className="h-3.5 w-3.5" />
                      Ver candidatura ativa ({activeApp.status})
                    </Link>
                  ) : (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handlePrepareApplication()}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
                    >
                      <Send className="h-3.5 w-3.5" />
                      Preparar candidatura
                    </button>
                  )}
                  {job.status !== 'DISCARDED' && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleDiscardJob()}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-rose-800 px-3 py-2 text-xs text-rose-300 hover:bg-rose-950/60 disabled:opacity-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Descartar vaga
                    </button>
                  )}
                </div>
              </div>

              <div className="whitespace-pre-wrap rounded-lg border border-slate-800 bg-slate-950/70 p-4 text-sm leading-relaxed text-slate-300">
                {job.description}
              </div>
            </Card>

            {latestAnalysis && (
              <Card className="space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-semibold text-white">
                    Última análise de compatibilidade
                  </h2>
                  <Badge tone={latestAnalysis.score >= 75 ? 'emerald' : 'amber'}>
                    {latestAnalysis.score}% ({latestAnalysis.classification})
                  </Badge>
                </div>
                <p className="text-sm text-slate-300">
                  {latestAnalysis.explanation}
                </p>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <p className="mb-1 text-xs font-semibold text-emerald-400">
                      Pontos fortes
                    </p>
                    <ul className="list-disc space-y-1 pl-4 text-xs text-slate-300">
                      {latestAnalysis.strengths.map((s) => (
                        <li key={s}>{s}</li>
                      ))}
                    </ul>
                  </div>
                  <div>
                    <p className="mb-1 text-xs font-semibold text-amber-400">
                      Lacunas / Atenção
                    </p>
                    <ul className="list-disc space-y-1 pl-4 text-xs text-slate-300">
                      {latestAnalysis.gaps.map((g) => (
                        <li key={g}>{g}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              </Card>
            )}
          </>
        )}
      </div>
    </AppShell>
  );
}
