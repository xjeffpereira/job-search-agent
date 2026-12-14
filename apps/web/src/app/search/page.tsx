'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { Pause, Play, Plus, RefreshCw } from 'lucide-react';
import { AppShell } from '../../components/app-shell';
import {
  Badge,
  Card,
  EmptyState,
  ErrorState,
  LoadingState,
} from '../../components/ui';
import { ApiError, apiRequest } from '../../services/api';

interface SearchConfigItem {
  id: string;
  name: string;
  roles: string[];
  keywords: string[];
  excludedKeywords: string[];
  modalities: string[];
  minCompatibilityScore: number;
  intervalMinutes: number;
  isActive: boolean;
  isPaused: boolean;
  lastRunAt: string | null;
}

interface JobSourceItem {
  id: string;
  provider: string;
  displayName: string;
  tier: string;
  integrationMethod: string;
  searchAvailable: boolean;
  applyMode: string;
  limitations: string[];
  configJson?: {
    greenhouseBoards?: string[];
    leverSites?: string[];
    rssFeeds?: string[];
  };
  isEnabled: boolean;
  lastSyncAt: string | null;
}

export default function SearchConfigPage() {
  const router = useRouter();
  const [configs, setConfigs] = useState<SearchConfigItem[]>([]);
  const [sources, setSources] = useState<JobSourceItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [newName, setNewName] = useState('Busca Principal');
  const [newRoles, setNewRoles] = useState('Product Owner, Product Manager');
  const [newKeywords, setNewKeywords] = useState('Scrum, Backlog, SaaS');
  const [greenhouseInput, setGreenhouseInput] = useState('');
  const [leverInput, setLeverInput] = useState('');
  const [rssInput, setRssInput] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [cfgRes, srcRes] = await Promise.all([
        apiRequest<SearchConfigItem[]>('/search/configs'),
        apiRequest<JobSourceItem[]>('/search/sources'),
      ]);
      setConfigs(cfgRes);
      setSources(srcRes);
      const careerSrc = srcRes.find((s) => s.provider === 'CAREER_SITE');
      if (careerSrc?.configJson) {
        setGreenhouseInput((careerSrc.configJson.greenhouseBoards ?? []).join(', '));
        setLeverInput((careerSrc.configJson.leverSites ?? []).join(', '));
        setRssInput((careerSrc.configJson.rssFeeds ?? []).join(', '));
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        router.push('/login');
        return;
      }
      setError(err instanceof ApiError ? err.message : 'Erro ao carregar buscas');
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  async function handleCreateConfig(event: FormEvent) {
    event.preventDefault();
    setNotice(null);
    try {
      await apiRequest('/search/configs', {
        method: 'POST',
        body: JSON.stringify({
          name: newName,
          roles: newRoles
            .split(',')
            .map((v) => v.trim())
            .filter(Boolean),
          keywords: newKeywords
            .split(',')
            .map((v) => v.trim())
            .filter(Boolean),
          modalities: ['REMOTE', 'HYBRID'],
          intervalMinutes: 120,
          minCompatibilityScore: 75,
        }),
      });
      setNotice('Configuração de busca criada.');
      await loadData();
    } catch (err) {
      setNotice(err instanceof ApiError ? err.message : 'Erro ao criar busca');
    }
  }

  async function toggleConfigPause(cfg: SearchConfigItem) {
    setNotice(null);
    try {
      await apiRequest(
        `/search/configs/${cfg.id}/${cfg.isPaused ? 'resume' : 'pause'}`,
        { method: 'POST' },
      );
      await loadData();
    } catch (err) {
      setNotice(err instanceof ApiError ? err.message : 'Falha ao alternar pausa');
    }
  }

  async function toggleSource(src: JobSourceItem) {
    setNotice(null);
    try {
      await apiRequest(`/search/sources/${src.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isEnabled: !src.isEnabled }),
      });
      await loadData();
    } catch (err) {
      setNotice(err instanceof ApiError ? err.message : 'Erro ao atualizar fonte');
    }
  }

  async function saveCareerSiteConfig(sourceId: string) {
    setNotice(null);
    try {
      const splitList = (val: string) =>
        val
          .split(',')
          .map((item) => item.trim())
          .filter(Boolean);
      await apiRequest(`/search/sources/${sourceId}`, {
        method: 'PATCH',
        body: JSON.stringify({
          configJson: {
            greenhouseBoards: splitList(greenhouseInput),
            leverSites: splitList(leverInput),
            rssFeeds: splitList(rssInput),
          },
        }),
      });
      setNotice('Boards e feeds da fonte CAREER_SITE salvos com sucesso.');
      await loadData();
    } catch (err) {
      setNotice(
        err instanceof ApiError
          ? err.message
          : 'Erro ao salvar configuração de boards/feeds',
      );
    }
  }

  async function runManualSearch(configId?: string) {
    const targetId =
      configId ??
      configs.find((c) => c.isActive && !c.isPaused)?.id ??
      configs[0]?.id;
    if (!targetId) {
      setNotice('Crie uma configuração de busca antes de executar.');
      return;
    }
    setNotice(null);
    try {
      await apiRequest(`/search/configs/${targetId}/run`, {
        method: 'POST',
        body: JSON.stringify({}),
      });
      setNotice('Busca manual enfileirada no BullMQ.');
    } catch (err) {
      setNotice(err instanceof ApiError ? err.message : 'Falha ao executar busca');
    }
  }

  return (
    <AppShell
      title="Buscas & Fontes"
      subtitle="Configure critérios de busca, intervalo de 2 horas e fontes autorizadas."
      actions={
        <button
          type="button"
          onClick={() => void runManualSearch()}
          className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-500"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Executar busca manual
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
          <>
            <Card>
              <h2 className="mb-3 text-base font-semibold text-white">
                Nova configuração de busca
              </h2>
              <form
                onSubmit={(e) => void handleCreateConfig(e)}
                className="grid gap-3 md:grid-cols-4"
              >
                <input
                  type="text"
                  required
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Nome"
                  className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
                />
                <input
                  type="text"
                  value={newRoles}
                  onChange={(e) => setNewRoles(e.target.value)}
                  placeholder="Cargos (vírgula)"
                  className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
                />
                <input
                  type="text"
                  value={newKeywords}
                  onChange={(e) => setNewKeywords(e.target.value)}
                  placeholder="Palavras-chave"
                  className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
                />
                <button
                  type="submit"
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-500"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Adicionar busca
                </button>
              </form>
            </Card>

            <div className="grid gap-6 lg:grid-cols-2">
              <Card>
                <h2 className="mb-3 text-base font-semibold text-white">
                  Configurações salvas
                </h2>
                {configs.length === 0 ? (
                  <EmptyState
                    title="Sem configurações"
                    description="Crie uma configuração acima para iniciar buscas automáticas."
                  />
                ) : (
                  <div className="space-y-3">
                    {configs.map((cfg) => (
                      <div
                        key={cfg.id}
                        className="rounded-lg border border-slate-800 bg-slate-950/60 p-3.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-sm font-semibold text-white">
                            {cfg.name}
                          </p>
                          <div className="flex gap-1.5">
                            {cfg.isActive && <Badge tone="emerald">Ativa</Badge>}
                            {cfg.isPaused && <Badge tone="amber">Pausada</Badge>}
                          </div>
                        </div>
                        <p className="mt-1 text-xs text-slate-400">
                          Cargos: {cfg.roles.join(', ') || '—'} • Score mínimo:{' '}
                          {cfg.minCompatibilityScore}% • Intervalo:{' '}
                          {cfg.intervalMinutes} min
                        </p>
                        <div className="mt-2.5 flex gap-2">
                          <button
                            type="button"
                            onClick={() => void toggleConfigPause(cfg)}
                            className="inline-flex items-center gap-1 rounded-md border border-slate-700 px-2.5 py-1 text-xs text-slate-200 hover:bg-slate-800"
                          >
                            {cfg.isPaused ? (
                              <>
                                <Play className="h-3 w-3 text-emerald-400" />
                                Retomar
                              </>
                            ) : (
                              <>
                                <Pause className="h-3 w-3 text-amber-400" />
                                Pausar
                              </>
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => void runManualSearch(cfg.id)}
                            className="inline-flex items-center gap-1 rounded-md border border-emerald-800 bg-emerald-950/40 px-2.5 py-1 text-xs text-emerald-300 hover:bg-emerald-900/50"
                          >
                            <RefreshCw className="h-3 w-3" />
                            Executar busca
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </Card>

              <Card>
                <h2 className="mb-3 text-base font-semibold text-white">
                  Fontes de vagas e disponibilidade
                </h2>
                <div className="space-y-3">
                  {sources.map((src) => (
                    <div
                      key={src.id}
                      className="rounded-lg border border-slate-800 bg-slate-950/60 p-3.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <p className="text-sm font-semibold text-white">
                            {src.displayName}
                          </p>
                          <p className="text-xs text-slate-400">
                            {src.integrationMethod} • Envio: {src.applyMode}
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          <Badge tone={src.searchAvailable ? 'emerald' : 'amber'}>
                            {src.searchAvailable ? 'Busca ativa' : 'Link/Manual'}
                          </Badge>
                          <button
                            type="button"
                            onClick={() => void toggleSource(src)}
                            className={`rounded-md px-2.5 py-1 text-xs font-medium ${
                              src.isEnabled
                                ? 'bg-emerald-950 text-emerald-300 border border-emerald-800'
                                : 'bg-slate-800 text-slate-400 border border-slate-700'
                            }`}
                          >
                            {src.isEnabled ? 'Habilitada' : 'Desabilitada'}
                          </button>
                        </div>
                      </div>
                      {src.limitations.length > 0 && (
                        <p className="mt-1.5 text-xs text-slate-500">
                          {src.limitations[0]}
                        </p>
                      )}
                      {src.provider !== 'CAREER_SITE' && (
                        <p className="mt-1.5 text-xs text-sky-300/90">
                          Ingestão automática disponível via alertas de e-mail
                          (<code className="text-emerald-300">IMAP_ENABLED=true</code>{' '}
                          ou importação em Vagas).
                        </p>
                      )}
                      {src.provider === 'CAREER_SITE' && (
                        <div className="mt-3 space-y-2 border-t border-slate-800/80 pt-3">
                          <div className="grid gap-2 sm:grid-cols-3">
                            <input
                              type="text"
                              value={greenhouseInput}
                              onChange={(e) => setGreenhouseInput(e.target.value)}
                              placeholder="Greenhouse boards (ex: nubank, stripe)"
                              className="rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
                            />
                            <input
                              type="text"
                              value={leverInput}
                              onChange={(e) => setLeverInput(e.target.value)}
                              placeholder="Lever sites (ex: netflix)"
                              className="rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
                            />
                            <input
                              type="text"
                              value={rssInput}
                              onChange={(e) => setRssInput(e.target.value)}
                              placeholder="Feeds RSS (https://...)"
                              className="rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
                            />
                          </div>
                          <button
                            type="button"
                            onClick={() => void saveCareerSiteConfig(src.id)}
                            className="rounded-md border border-emerald-800 bg-emerald-950/50 px-3 py-1 text-xs font-medium text-emerald-300 hover:bg-emerald-900/60"
                          >
                            Salvar boards/feeds
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </Card>
            </div>
          </>
        )}
      </div>
    </AppShell>
  );
}
