'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { Save } from 'lucide-react';
import { AppShell } from '../../components/app-shell';
import {
  Badge,
  Card,
  EmptyState,
  ErrorState,
  LoadingState,
} from '../../components/ui';
import { ApiError, apiRequest } from '../../services/api';

interface AutomationConfig {
  automationEnabled: boolean;
  isPaused: boolean;
  defaultMode: string;
  maxApplicationsPerDay: number;
}

interface AutomationLog {
  id: string;
  eventType: string;
  previousStatus: string | null;
  newStatus: string;
  actor: string;
  message: string;
  createdAt: string;
  application: {
    id: string;
    job: { title: string; company: string };
  };
}

export default function SettingsAndAutomationLogsPage() {
  const router = useRouter();
  const [config, setConfig] = useState<AutomationConfig | null>(null);
  const [logs, setLogs] = useState<AutomationLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [cfgRes, logsRes] = await Promise.all([
        apiRequest<AutomationConfig>('/automation/config'),
        apiRequest<AutomationLog[]>('/automation/logs?limit=50'),
      ]);
      setConfig(cfgRes);
      setLogs(logsRes);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        router.push('/login');
        return;
      }
      setError(
        err instanceof ApiError
          ? err.message
          : 'Erro ao carregar configurações',
      );
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  async function saveConfig(event: FormEvent) {
    event.preventDefault();
    if (!config) return;
    setNotice(null);
    try {
      await apiRequest('/automation/config', {
        method: 'PATCH',
        body: JSON.stringify(config),
      });
      setNotice('Configurações de automação salvas.');
      await loadData();
    } catch (err) {
      setNotice(
        err instanceof ApiError ? err.message : 'Falha ao salvar configurações',
      );
    }
  }

  return (
    <AppShell
      title="Configurações & Histórico de Automações"
      subtitle="Controle de pausa global (RN015), limites diários e trilha de auditoria."
    >
      <div className="space-y-6">
        {notice && (
          <div className="rounded-lg border border-sky-800 bg-sky-950/50 px-4 py-2.5 text-xs text-sky-200">
            {notice}
          </div>
        )}
        {loading && <LoadingState />}
        {error && <ErrorState message={error} onRetry={() => void loadData()} />}

        {!loading && !error && config && (
          <>
            <Card>
              <h2 className="mb-4 text-base font-semibold text-white">
                Controles de automação
              </h2>
              <form
                onSubmit={(e) => void saveConfig(e)}
                className="grid gap-4 md:grid-cols-4 md:items-end"
              >
                <label className="flex items-center gap-2 text-xs text-slate-300">
                  <input
                    type="checkbox"
                    checked={config.isPaused}
                    onChange={(e) =>
                      setConfig({ ...config, isPaused: e.target.checked })
                    }
                    className="accent-amber-500"
                  />
                  <span>Pausar envios automáticos (RN015)</span>
                </label>

                <div>
                  <label className="mb-1 block text-xs text-slate-400">
                    Modo padrão
                  </label>
                  <select
                    value={config.defaultMode}
                    onChange={(e) =>
                      setConfig({ ...config, defaultMode: e.target.value })
                    }
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
                  >
                    <option value="BROWSER_ASSISTED">BROWSER_ASSISTED</option>
                    <option value="MANUAL">MANUAL</option>
                    <option value="API">API</option>
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs text-slate-400">
                    Limite diário de envios
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={50}
                    value={config.maxApplicationsPerDay}
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        maxApplicationsPerDay: Number(e.target.value),
                      })
                    }
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
                  />
                </div>

                <button
                  type="submit"
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-500"
                >
                  <Save className="h-3.5 w-3.5" />
                  Salvar
                </button>
              </form>
            </Card>

            <Card>
              <h2 className="mb-3 text-base font-semibold text-white">
                Histórico de automações (ApplicationLog)
              </h2>
              {logs.length === 0 ? (
                <EmptyState
                  title="Sem logs registrados"
                  description="Todos os eventos de criação, aprovação, invalidação e envio ficam registrados aqui."
                />
              ) : (
                <div className="divide-y divide-slate-800">
                  {logs.map((log) => (
                    <div
                      key={log.id}
                      className="flex flex-col gap-1 py-3 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div>
                        <p className="text-sm font-medium text-white">
                          {log.application.job.title} —{' '}
                          <span className="text-slate-400">
                            {log.application.job.company}
                          </span>
                        </p>
                        <p className="text-xs text-slate-400">{log.message}</p>
                      </div>
                      <div className="flex items-center gap-2">
                        <Badge tone="sky">{log.eventType}</Badge>
                        <Badge>{log.actor}</Badge>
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
      </div>
    </AppShell>
  );
}
