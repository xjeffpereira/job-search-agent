'use client';

import { RefreshCw, CheckCircle2, AlertTriangle } from 'lucide-react';
import { useHealth } from '@/hooks/use-health';

const SERVICE_LABELS: Record<'api' | 'database' | 'redis' | 'worker', string> = {
  api: 'NestJS API',
  database: 'PostgreSQL',
  redis: 'Redis',
  worker: 'BullMQ Worker',
};

export function ServiceStatusCard() {
  const { data, loading, error, reload } = useHealth();

  return (
    <section className="rounded-xl border border-slate-800 bg-slate-900/70 p-6 shadow-lg">
      <div className="flex items-center justify-between gap-4 border-b border-slate-800 pb-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-100">
            Comunicação entre Serviços
          </h2>
          <p className="text-sm text-slate-400">
            Verificação em tempo real via GET /health
          </p>
        </div>
        <button
          type="button"
          onClick={() => void reload()}
          disabled={loading}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-sm font-medium text-slate-200 hover:bg-slate-700 disabled:opacity-50"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          Atualizar
        </button>
      </div>

      {loading && !data && (
        <p className="mt-4 text-sm text-slate-400">Consultando serviços...</p>
      )}

      {error && (
        <div className="mt-4 flex items-center gap-2 rounded-lg border border-red-900/60 bg-red-950/40 p-3 text-sm text-red-300">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>Erro ao conectar com a API: {error}</span>
        </div>
      )}

      {data && (
        <div className="mt-4 space-y-3">
          <div className="flex items-center gap-2 text-sm">
            {data.status === 'ok' ? (
              <CheckCircle2 className="h-4 w-4 text-emerald-400" />
            ) : (
              <AlertTriangle className="h-4 w-4 text-amber-400" />
            )}
            <span className="font-medium">
              Status geral: {data.status === 'ok' ? 'Operacional' : 'Degradado'}
            </span>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {(Object.keys(SERVICE_LABELS) as Array<keyof typeof SERVICE_LABELS>).map(
              (key) => {
                const state = data.services[key];
                const isUp = state === 'up';
                return (
                  <div
                    key={key}
                    className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-950/60 px-4 py-3"
                  >
                    <span className="text-sm font-medium text-slate-200">
                      {SERVICE_LABELS[key]}
                    </span>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-xs font-semibold uppercase ${
                        isUp
                          ? 'bg-emerald-500/15 text-emerald-300'
                          : 'bg-red-500/15 text-red-300'
                      }`}
                    >
                      {state}
                    </span>
                  </div>
                );
              },
            )}
          </div>
        </div>
      )}
    </section>
  );
}
