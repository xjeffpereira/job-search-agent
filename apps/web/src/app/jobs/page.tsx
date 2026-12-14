'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ExternalLink, Mail, Plus } from 'lucide-react';
import { AppShell } from '../../components/app-shell';
import {
  Badge,
  Card,
  EmptyState,
  ErrorState,
  LoadingState,
} from '../../components/ui';
import { ApiError, apiRequest } from '../../services/api';

interface JobItem {
  id: string;
  title: string;
  company: string;
  url: string;
  modality: string | null;
  status: string;
  createdAt: string;
  source?: { displayName: string };
}

export default function JobsPage() {
  const router = useRouter();
  const [jobs, setJobs] = useState<JobItem[]>([]);
  const [statusFilter, setStatusFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [title, setTitle] = useState('');
  const [company, setCompany] = useState('');
  const [url, setUrl] = useState('');
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [alertSubject, setAlertSubject] = useState('');
  const [alertContent, setAlertContent] = useState('');
  const [importingAlert, setImportingAlert] = useState(false);

  const loadJobs = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = statusFilter ? `?status=${statusFilter}&limit=50` : '?limit=50';
      const res = await apiRequest<{ items: JobItem[] }>(`/jobs${qs}`);
      setJobs(res.items);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        router.push('/login');
        return;
      }
      setError(err instanceof ApiError ? err.message : 'Erro ao listar vagas');
    } finally {
      setLoading(false);
    }
  }, [router, statusFilter]);

  useEffect(() => {
    void loadJobs();
  }, [loadJobs]);

  async function handleIngest(event: FormEvent) {
    event.preventDefault();
    setSubmitting(true);
    setNotice(null);
    try {
      await apiRequest('/jobs/ingest', {
        method: 'POST',
        body: JSON.stringify({
          title,
          company,
          url,
          description,
          modality: 'REMOTE',
        }),
      });
      setTitle('');
      setCompany('');
      setUrl('');
      setDescription('');
      setNotice('Vaga incluída com sucesso e verificada contra duplicidade.');
      await loadJobs();
    } catch (err) {
      setNotice(err instanceof ApiError ? err.message : 'Falha ao incluir vaga');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleEmailAlertIngest(event: FormEvent) {
    event.preventDefault();
    setImportingAlert(true);
    setNotice(null);
    try {
      const looksHtml = /<[a-z][\s\S]*>/i.test(alertContent);
      const res = await apiRequest<{
        parsedCount: number;
        createdCount: number;
        duplicateCount: number;
        enqueuedAnalysisCount: number;
        providers: string[];
      }>('/jobs/ingest-email', {
        method: 'POST',
        body: JSON.stringify({
          subject: alertSubject.trim() || undefined,
          ...(looksHtml ? { html: alertContent } : { text: alertContent }),
        }),
      });
      setAlertSubject('');
      setAlertContent('');
      setNotice(
        `Alerta processado: ${res.parsedCount} vagas extraídas (${res.createdCount} novas, ${res.duplicateCount} duplicadas, ${res.enqueuedAnalysisCount} enviadas para análise Gemini).`,
      );
      await loadJobs();
    } catch (err) {
      setNotice(
        err instanceof ApiError ? err.message : 'Falha ao processar alerta de e-mail',
      );
    } finally {
      setImportingAlert(false);
    }
  }

  return (
    <AppShell
      title="Vagas"
      subtitle="Oportunidades localizadas, deduplicadas e prontas para análise Gemini."
      actions={
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-200"
        >
          <option value="">Todos os status</option>
          <option value="NEW">NEW</option>
          <option value="ANALYZED">ANALYZED</option>
          <option value="DISCARDED">DISCARDED</option>
          <option value="EXPIRED">EXPIRED</option>
        </select>
      }
    >
      <div className="space-y-6">
        {notice && (
          <div className="rounded-lg border border-sky-800 bg-sky-950/50 px-4 py-2.5 text-xs text-sky-200">
            {notice}
          </div>
        )}

        <Card>
          <h2 className="mb-3 text-base font-semibold text-white">
            Inclusão manual de vaga por link
          </h2>
          <form onSubmit={(e) => void handleIngest(e)} className="space-y-3">
            <div className="grid gap-3 md:grid-cols-3">
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Cargo (ex: Product Owner)"
                className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
              />
              <input
                type="text"
                required
                value={company}
                onChange={(e) => setCompany(e.target.value)}
                placeholder="Empresa"
                className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
              />
              <input
                type="url"
                required
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="https://empresa.com/vagas/123"
                className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
              />
            </div>
            <textarea
              required
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Descrição completa ou requisitos da vaga"
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
            />
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
            >
              <Plus className="h-3.5 w-3.5" />
              {submitting ? 'Salvando...' : 'Incluir vaga'}
            </button>
          </form>
        </Card>

        <Card>
          <h2 className="mb-1 text-base font-semibold text-white">
            Importar alerta de e-mail (LinkedIn / Indeed / Gupy)
          </h2>
          <p className="mb-3 text-xs text-slate-400">
            Cole o texto ou HTML de um e-mail de alerta oficial. As vagas são
            extraídas, deduplicadas e enviadas automaticamente para análise
            Gemini. (Para coleta automática em segundo plano, ative{' '}
            <code className="text-emerald-300">IMAP_ENABLED=true</code> no{' '}
            <code className="text-emerald-300">.env</code>.)
          </p>
          <form
            onSubmit={(e) => void handleEmailAlertIngest(e)}
            className="space-y-3"
          >
            <input
              type="text"
              value={alertSubject}
              onChange={(e) => setAlertSubject(e.target.value)}
              placeholder="Assunto do e-mail (opcional, ex: Alerta de vagas LinkedIn)"
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
            />
            <textarea
              required
              rows={3}
              value={alertContent}
              onChange={(e) => setAlertContent(e.target.value)}
              placeholder="Cole aqui o conteúdo ou código HTML do e-mail de alerta com os links das vagas..."
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
            />
            <button
              type="submit"
              disabled={importingAlert}
              className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-700 bg-emerald-950/60 px-3.5 py-2 text-xs font-semibold text-emerald-300 hover:bg-emerald-900/60 disabled:opacity-50"
            >
              <Mail className="h-3.5 w-3.5" />
              {importingAlert ? 'Extraindo...' : 'Importar alerta de e-mail'}
            </button>
          </form>
        </Card>

        {loading && <LoadingState />}
        {error && <ErrorState message={error} onRetry={() => void loadJobs()} />}

        {!loading && !error && jobs.length === 0 && (
          <EmptyState
            title="Nenhuma vaga encontrada"
            description="Execute uma busca em Buscas & Fontes ou inclua uma vaga manualmente acima."
          />
        )}

        {!loading && !error && jobs.length > 0 && (
          <div className="grid gap-3">
            {jobs.map((job) => (
              <Card key={job.id} className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <Link
                    href={`/jobs/${job.id}`}
                    className="text-base font-semibold text-white hover:text-emerald-400"
                  >
                    {job.title}
                  </Link>
                  <p className="text-xs text-slate-400">
                    {job.company} • {job.modality ?? 'Não informada'} •{' '}
                    {job.source?.displayName ?? 'Manual'}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone={job.status === 'ANALYZED' ? 'emerald' : 'slate'}>
                    {job.status}
                  </Badge>
                  <a
                    href={job.url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 rounded-md border border-slate-700 px-2.5 py-1 text-xs text-slate-300 hover:bg-slate-800"
                  >
                    <ExternalLink className="h-3 w-3" />
                    Link
                  </a>
                  <Link
                    href={`/jobs/${job.id}`}
                    className="rounded-md bg-slate-800 px-3 py-1 text-xs font-medium text-white hover:bg-slate-700"
                  >
                    Abrir detalhes
                  </Link>
                </div>
              </Card>
            ))}
          </div>
        )}
      </div>
    </AppShell>
  );
}
