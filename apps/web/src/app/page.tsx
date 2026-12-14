'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertTriangle,
  Briefcase,
  CheckCircle2,
  Clock,
  PauseCircle,
  Play,
  PlayCircle,
  Sparkles,
  Trophy,
} from 'lucide-react';
import { AppShell } from '../components/app-shell';
import { ServiceStatusCard } from '../components/service-status-card';
import {
  Badge,
  Card,
  EmptyState,
  ErrorState,
  LoadingState,
} from '../components/ui';
import { ApiError, apiRequest } from '../services/api';

interface DashboardData {
  jobsTotal: number;
  compatibleCount: number;
  pendingCount: number;
  submittedCount: number;
  failedCount: number;
  interviewsCount: number;
  isPaused: boolean;
  activeSearchConfigId: string | null;
  logs: Array<{
    id: string;
    eventType: string;
    message: string;
    createdAt: string;
    application: {
      id: string;
      status: string;
      job: { title: string; company: string };
    };
  }>;
}

export default function DashboardPage() {
  const router = useRouter();
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [jobsRes, analysisRes, appsRes, autoConfig, logs, searchConfigs] =
        await Promise.all([
          apiRequest<{ total: number }>('/jobs?limit=1'),
          apiRequest<Array<{ score: number }>>('/analysis'),
          apiRequest<{
            items: Array<{ status: string; outcomeStatus: string }>;
          }>('/applications?limit=100'),
          apiRequest<{ isPaused: boolean }>('/automation/config'),
          apiRequest<DashboardData['logs']>('/automation/logs?limit=10'),
          apiRequest<Array<{ id: string; isActive: boolean; isPaused: boolean }>>(
            '/search/configs',
          ),
        ]);

      const apps = appsRes.items ?? [];
      const activeConfig =
        searchConfigs.find((c) => c.isActive && !c.isPaused) ?? searchConfigs[0];
      setData({
        jobsTotal: jobsRes.total ?? 0,
        compatibleCount: (Array.isArray(analysisRes) ? analysisRes : []).filter(
          (a) => a.score >= 75,
        ).length,
        pendingCount: apps.filter((a) => a.status === 'PENDING_REVIEW').length,
        submittedCount: apps.filter((a) => a.status === 'SUBMITTED').length,
        failedCount: apps.filter(
          (a) => a.status === 'FAILED' || a.status === 'NEEDS_ACTION',
        ).length,
        interviewsCount: apps.filter((a) => a.outcomeStatus === 'INTERVIEW').length,
        isPaused: autoConfig.isPaused,
        activeSearchConfigId: activeConfig?.id ?? null,
        logs,
      });
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        router.push('/login');
        return;
      }
      setError(
        err instanceof ApiError ? err.message : 'Erro ao carregar dashboard',
      );
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  async function toggleAutomationPause() {
    if (!data) return;
    setBusyAction('pause');
    setBanner(null);
    try {
      const updated = await apiRequest<{ isPaused: boolean }>('/automation/config', {
        method: 'PATCH',
        body: JSON.stringify({ isPaused: !data.isPaused }),
      });
      setData({ ...data, isPaused: updated.isPaused });
      setBanner(
        updated.isPaused
          ? 'Automação pausada com segurança (RN015).'
          : 'Automação retomada.',
      );
    } catch (err) {
      setBanner(err instanceof ApiError ? err.message : 'Falha ao atualizar pausa');
    } finally {
      setBusyAction(null);
    }
  }

  async function triggerManualSearch() {
    if (!data?.activeSearchConfigId) {
      setBanner(
        'Nenhuma configuração de busca encontrada. Crie uma na aba Buscas & Fontes.',
      );
      return;
    }
    setBusyAction('search');
    setBanner(null);
    try {
      await apiRequest(`/search/configs/${data.activeSearchConfigId}/run`, {
        method: 'POST',
        body: JSON.stringify({}),
      });
      setBanner('Busca manual enfileirada no BullMQ.');
    } catch (err) {
      setBanner(err instanceof ApiError ? err.message : 'Falha ao iniciar busca');
    } finally {
      setBusyAction(null);
    }
  }

  return (
    <AppShell
      title="Dashboard"
      subtitle="Visão geral do funil de vagas, análises Gemini e aprovações."
      actions={
        <>
          <button
            type="button"
            disabled={busyAction !== null || !data}
            onClick={() => void toggleAutomationPause()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800 disabled:opacity-50"
          >
            {data?.isPaused ? (
              <>
                <PlayCircle className="h-4 w-4 text-emerald-400" />
                Retomar automação
              </>
            ) : (
              <>
                <PauseCircle className="h-4 w-4 text-amber-400" />
                Pausar automação
              </>
            )}
          </button>
          <button
            type="button"
            disabled={busyAction !== null}
            onClick={() => void triggerManualSearch()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
          >
            <Play className="h-3.5 w-3.5" />
            Executar busca agora
          </button>
        </>
      }
    >
      <div className="space-y-6">
        {banner && (
          <div className="rounded-lg border border-emerald-800/70 bg-emerald-950/40 px-4 py-2.5 text-xs text-emerald-200">
            {banner}
          </div>
        )}

        {loading && <LoadingState label="Carregando métricas do dashboard..." />}
        {error && <ErrorState message={error} onRetry={() => void loadDashboard()} />}

        {data && (
          <>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <Card>
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span>Vagas encontradas</span>
                  <Briefcase className="h-4 w-4 text-sky-400" />
                </div>
                <p className="mt-2 text-3xl font-bold text-white">
                  {data.jobsTotal}
                </p>
              </Card>

              <Card>
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span>Vagas compatíveis (≥ 75%)</span>
                  <Sparkles className="h-4 w-4 text-emerald-400" />
                </div>
                <p className="mt-2 text-3xl font-bold text-emerald-400">
                  {data.compatibleCount}
                </p>
              </Card>

              <Card>
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span>Candidaturas pendentes</span>
                  <Clock className="h-4 w-4 text-amber-400" />
                </div>
                <p className="mt-2 text-3xl font-bold text-amber-300">
                  {data.pendingCount}
                </p>
              </Card>

              <Card>
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span>Enviadas</span>
                  <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                </div>
                <p className="mt-2 text-3xl font-bold text-white">
                  {data.submittedCount}
                </p>
              </Card>

              <Card>
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span>Falhas / Ação necessária</span>
                  <AlertTriangle className="h-4 w-4 text-rose-400" />
                </div>
                <p className="mt-2 text-3xl font-bold text-rose-300">
                  {data.failedCount}
                </p>
              </Card>

              <Card>
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span>Entrevistas identificadas</span>
                  <Trophy className="h-4 w-4 text-amber-300" />
                </div>
                <p className="mt-2 text-3xl font-bold text-white">
                  {data.interviewsCount}
                </p>
              </Card>
            </div>

            <Card>
              <div className="mb-4 flex items-center justify-between">
                <h2 className="text-base font-semibold text-white">
                  Atividades recentes
                </h2>
                <Link
                  href="/settings"
                  className="text-xs font-medium text-emerald-400 hover:underline"
                >
                  Ver histórico completo
                </Link>
              </div>
              {data.logs.length === 0 ? (
                <EmptyState
                  title="Nenhuma atividade registrada ainda"
                  description="Faça upload do currículo, cadastre ou busque vagas e prepare sua primeira candidatura."
                />
              ) : (
                <div className="divide-y divide-slate-800">
                  {data.logs.map((log) => (
                    <div
                      key={log.id}
                      className="flex flex-col gap-1 py-3 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div>
                        <p className="text-sm font-medium text-slate-200">
                          {log.application.job.title} —{' '}
                          <span className="text-slate-400">
                            {log.application.job.company}
                          </span>
                        </p>
                        <p className="text-xs text-slate-400">{log.message}</p>
                      </div>
                      <div className="flex items-center gap-2">
                        <Badge tone="sky">{log.eventType}</Badge>
                        <span className="text-xs text-slate-500">
                          {new Date(log.createdAt).toLocaleString('pt-BR')}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          </>
        )}

        <ServiceStatusCard />
      </div>
    </AppShell>
  );
}
