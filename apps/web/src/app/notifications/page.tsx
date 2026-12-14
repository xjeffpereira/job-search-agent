'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { CheckCheck, Save } from 'lucide-react';
import { AppShell } from '../../components/app-shell';
import {
  Badge,
  Card,
  EmptyState,
  ErrorState,
  LoadingState,
} from '../../components/ui';
import { ApiError, apiRequest } from '../../services/api';

interface NotificationItem {
  id: string;
  type: string;
  title: string;
  body: string;
  readAt: string | null;
  emailStatus: string;
  createdAt: string;
}

interface NotificationConfig {
  emailEnabled: boolean;
  dashboardEnabled: boolean;
  notifyNewCompatibleJob: boolean;
  notifyPendingApproval: boolean;
  notifySubmissionResult: boolean;
  notifyNeedsAction: boolean;
  dailySummaryHour: number;
  timezone: string;
}

export default function NotificationsPage() {
  const router = useRouter();
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [config, setConfig] = useState<NotificationConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [listRes, cfgRes] = await Promise.all([
        apiRequest<{ items: NotificationItem[]; unreadCount: number }>(
          '/notifications?limit=50',
        ),
        apiRequest<NotificationConfig>('/notifications/config'),
      ]);
      setItems(listRes.items);
      setUnreadCount(listRes.unreadCount);
      setConfig(cfgRes);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        router.push('/login');
        return;
      }
      setError(
        err instanceof ApiError
          ? err.message
          : 'Erro ao carregar notificações',
      );
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  async function markAllRead() {
    await apiRequest('/notifications/read-all', { method: 'POST' });
    await loadData();
  }

  async function markRead(id: string) {
    await apiRequest(`/notifications/${id}/read`, { method: 'PATCH' });
    await loadData();
  }

  async function saveConfig(event: FormEvent) {
    event.preventDefault();
    if (!config) return;
    setNotice(null);
    try {
      await apiRequest('/notifications/config', {
        method: 'PATCH',
        body: JSON.stringify(config),
      });
      setNotice('Preferências de notificação salvas.');
      await loadData();
    } catch (err) {
      setNotice(
        err instanceof ApiError ? err.message : 'Erro ao salvar preferências',
      );
    }
  }

  return (
    <AppShell
      title="Notificações"
      subtitle={`Central de alertas (${unreadCount} não lidas) e preferências de e-mail/resumo diário.`}
      actions={
        <button
          type="button"
          onClick={() => void markAllRead()}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 px-3 py-2 text-xs text-slate-200 hover:bg-slate-800"
        >
          <CheckCheck className="h-3.5 w-3.5" />
          Marcar todas como lidas
        </button>
      }
    >
      <div className="space-y-6">
        {notice && (
          <div className="rounded-lg border border-sky-800 bg-sky-950/50 px-4 py-2.5 text-xs text-sky-200">
            {notice}
          </div>
        )}
        {loading && <LoadingState />}
        {error && <ErrorState message={error} onRetry={() => void loadData()} />}

        {!loading && !error && (
          <div className="grid gap-6 lg:grid-cols-3">
            <div className="lg:col-span-2 space-y-3">
              {items.length === 0 ? (
                <EmptyState
                  title="Nenhuma notificação"
                  description="Os alertas de novas vagas compatíveis, aprovações e envios aparecerão aqui."
                />
              ) : (
                items.map((item) => (
                  <Card
                    key={item.id}
                    className={item.readAt ? 'opacity-75' : 'border-emerald-800/50'}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="text-sm font-semibold text-white">
                          {item.title}
                        </p>
                        <p className="mt-1 text-xs text-slate-300">{item.body}</p>
                        <p className="mt-2 text-xs text-slate-500">
                          {new Date(item.createdAt).toLocaleString('pt-BR')} •
                          E-mail: {item.emailStatus}
                        </p>
                      </div>
                      <div className="flex flex-col items-end gap-2">
                        <Badge tone={item.readAt ? 'slate' : 'emerald'}>
                          {item.type}
                        </Badge>
                        {!item.readAt && (
                          <button
                            type="button"
                            onClick={() => void markRead(item.id)}
                            className="text-xs text-emerald-400 hover:underline"
                          >
                            Marcar lida
                          </button>
                        )}
                      </div>
                    </div>
                  </Card>
                ))
              )}
            </div>

            {config && (
              <Card>
                <h2 className="mb-4 text-base font-semibold text-white">
                  Preferências
                </h2>
                <form onSubmit={(e) => void saveConfig(e)} className="space-y-3 text-xs text-slate-300">
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={config.emailEnabled}
                      onChange={(e) =>
                        setConfig({ ...config, emailEnabled: e.target.checked })
                      }
                      className="accent-emerald-500"
                    />
                    <span>Notificações por e-mail (Resend)</span>
                  </label>
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={config.dashboardEnabled}
                      onChange={(e) =>
                        setConfig({ ...config, dashboardEnabled: e.target.checked })
                      }
                      className="accent-emerald-500"
                    />
                    <span>Alertas no dashboard</span>
                  </label>
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={config.notifyNewCompatibleJob}
                      onChange={(e) =>
                        setConfig({
                          ...config,
                          notifyNewCompatibleJob: e.target.checked,
                        })
                      }
                      className="accent-emerald-500"
                    />
                    <span>Nova vaga compatível</span>
                  </label>
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={config.notifyPendingApproval}
                      onChange={(e) =>
                        setConfig({
                          ...config,
                          notifyPendingApproval: e.target.checked,
                        })
                      }
                      className="accent-emerald-500"
                    />
                    <span>Candidatura pendente de aprovação</span>
                  </label>
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={config.notifySubmissionResult}
                      onChange={(e) =>
                        setConfig({
                          ...config,
                          notifySubmissionResult: e.target.checked,
                        })
                      }
                      className="accent-emerald-500"
                    />
                    <span>Resultado de envio</span>
                  </label>
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={config.notifyNeedsAction}
                      onChange={(e) =>
                        setConfig({
                          ...config,
                          notifyNeedsAction: e.target.checked,
                        })
                      }
                      className="accent-emerald-500"
                    />
                    <span>Intervenção humana necessária</span>
                  </label>

                  <div className="pt-2">
                    <label className="mb-1 block text-slate-400">
                      Hora do resumo diário ({config.timezone})
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={23}
                      value={config.dailySummaryHour}
                      onChange={(e) =>
                        setConfig({
                          ...config,
                          dailySummaryHour: Number(e.target.value),
                        })
                      }
                      className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
                    />
                  </div>

                  <button
                    type="submit"
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 font-semibold text-white hover:bg-emerald-500"
                  >
                    <Save className="h-3.5 w-3.5" />
                    Salvar preferências
                  </button>
                </form>
              </Card>
            )}
          </div>
        )}
      </div>
    </AppShell>
  );
}
