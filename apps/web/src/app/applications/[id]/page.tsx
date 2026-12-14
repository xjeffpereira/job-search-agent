'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import {
  ArrowLeft,
  CheckCircle2,
  ExternalLink,
  Save,
  Send,
  ShieldAlert,
  XCircle,
} from 'lucide-react';
import { AppShell } from '../../../components/app-shell';
import {
  Badge,
  Card,
  ErrorState,
  LoadingState,
} from '../../../components/ui';
import { ApiError, apiRequest } from '../../../services/api';

interface ApplicationDetail {
  id: string;
  status: string;
  outcomeStatus: string;
  executionMode: string;
  resumeId: string;
  resumeVersion: number;
  coverLetter: string | null;
  missingFields: string[];
  approvedContentHash: string | null;
  approvedAt: string | null;
  approvalInvalidatedAt: string | null;
  submissionConfirmationRef: string | null;
  job: {
    id: string;
    title: string;
    company: string;
    url: string;
    description: string;
    source?: { displayName: string };
    analyses?: Array<{
      score: number;
      classification: string;
      explanation: string;
      strengths: string[];
      gaps: string[];
    }>;
  };
  resume: {
    id: string;
    originalFileName: string;
    version: number;
  };
  responses: Array<{
    id: string;
    questionKey: string;
    questionLabel: string;
    answerText: string;
    isRequired: boolean;
  }>;
  logs: Array<{
    id: string;
    eventType: string;
    message: string;
    createdAt: string;
  }>;
}

export default function ApplicationApprovalPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const [appData, setAppData] = useState<ApplicationDetail | null>(null);
  const [resumes, setResumes] = useState<
    Array<{ id: string; originalFileName: string; version: number; confirmedAt: string | null }>
  >([]);
  const [selectedResumeId, setSelectedResumeId] = useState('');
  const [coverLetter, setCoverLetter] = useState('');
  const [executionMode, setExecutionMode] = useState('BROWSER_ASSISTED');
  const [responses, setResponses] = useState<
    Array<{ questionKey: string; questionLabel: string; answerText: string; isRequired: boolean }>
  >([]);
  const [confirmationRef, setConfirmationRef] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const loadDetail = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [res, resumeList] = await Promise.all([
        apiRequest<ApplicationDetail>(`/applications/${params.id}`),
        apiRequest<
          Array<{ id: string; originalFileName: string; version: number; confirmedAt: string | null }>
        >('/resumes'),
      ]);
      setAppData(res);
      setResumes(resumeList.filter((r) => Boolean(r.confirmedAt)));
      setSelectedResumeId(res.resumeId);
      setCoverLetter(res.coverLetter ?? '');
      setExecutionMode(res.executionMode);
      setResponses(
        res.responses.map((r) => ({
          questionKey: r.questionKey,
          questionLabel: r.questionLabel,
          answerText: r.answerText,
          isRequired: r.isRequired,
        })),
      );
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        router.push('/login');
        return;
      }
      setError(
        err instanceof ApiError ? err.message : 'Erro ao carregar candidatura',
      );
    } finally {
      setLoading(false);
    }
  }, [params.id, router]);

  useEffect(() => {
    void loadDetail();
  }, [loadDetail]);

  async function handleSaveEdits() {
    if (!appData) return;
    setBusy(true);
    setNotice(null);
    try {
      await apiRequest(`/applications/${appData.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          resumeId: selectedResumeId || undefined,
          coverLetter,
          executionMode,
          responses: responses.map((r) => ({
            questionKey: r.questionKey,
            answerText: r.answerText,
          })),
        }),
      });
      setNotice(
        appData.status === 'APPROVED'
          ? 'Edições salvas. Aprovação anterior foi invalidada (RN007); reaprove para enviar.'
          : 'Edições salvas com sucesso.',
      );
      await loadDetail();
    } catch (err) {
      setNotice(err instanceof ApiError ? err.message : 'Falha ao salvar');
    } finally {
      setBusy(false);
    }
  }

  async function handleApprove() {
    if (!appData) return;
    setBusy(true);
    setNotice(null);
    try {
      await apiRequest(`/applications/${appData.id}/approve`, {
        method: 'POST',
        body: JSON.stringify({ confirmReview: true }),
      });
      setNotice('Candidatura aprovada com snapshot imutável (RN006/RN007).');
      await loadDetail();
    } catch (err) {
      setNotice(err instanceof ApiError ? err.message : 'Falha ao aprovar');
    } finally {
      setBusy(false);
    }
  }

  async function handleSubmit() {
    if (!appData) return;
    setBusy(true);
    setNotice(null);
    try {
      await apiRequest(`/applications/${appData.id}/submit`, {
        method: 'POST',
      });
      setNotice('Envio enfileirado no worker BullMQ.');
      await loadDetail();
    } catch (err) {
      setNotice(err instanceof ApiError ? err.message : 'Falha ao enfileirar envio');
    } finally {
      setBusy(false);
    }
  }

  async function handleCompleteAssisted() {
    if (!appData || !confirmationRef.trim()) return;
    setBusy(true);
    setNotice(null);
    try {
      await apiRequest(`/applications/${appData.id}/complete-assisted`, {
        method: 'POST',
        body: JSON.stringify({ submissionConfirmationRef: confirmationRef.trim() }),
      });
      setConfirmationRef('');
      setNotice('Envio assistido/manual confirmado como SUBMITTED.');
      await loadDetail();
    } catch (err) {
      setNotice(err instanceof ApiError ? err.message : 'Falha ao confirmar envio');
    } finally {
      setBusy(false);
    }
  }

  async function handleRejectOrCancel(action: 'reject' | 'cancel') {
    if (!appData) return;
    setBusy(true);
    setNotice(null);
    try {
      await apiRequest(`/applications/${appData.id}/${action}`, {
        method: 'POST',
        body: action === 'reject' ? JSON.stringify({}) : undefined,
      });
      await loadDetail();
    } catch (err) {
      setNotice(err instanceof ApiError ? err.message : 'Falha na operação');
    } finally {
      setBusy(false);
    }
  }

  const analysis = appData?.job.analyses?.[0];

  return (
    <AppShell
      title={appData ? `${appData.job.title} — ${appData.job.company}` : 'Revisão e Aprovação'}
      subtitle={
        appData
          ? `Origem: ${appData.job.source?.displayName ?? 'Manual'} • Currículo v${appData.resume.version} (${appData.resume.originalFileName})`
          : undefined
      }
      actions={
        <Link
          href="/applications"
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
        {error && <ErrorState message={error} onRetry={() => void loadDetail()} />}

        {appData && (
          <>
            <Card className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone="sky">{appData.status}</Badge>
                  {analysis && (
                    <Badge tone={analysis.score >= 75 ? 'emerald' : 'amber'}>
                      Compatibilidade: {analysis.score}%
                    </Badge>
                  )}
                  {appData.approvedContentHash && (
                    <Badge tone="emerald">
                      Snapshot: {appData.approvedContentHash.slice(0, 12)}…
                    </Badge>
                  )}
                </div>
                <a
                  href={appData.job.url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 px-3 py-1.5 text-xs text-slate-200 hover:bg-slate-800"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  Abrir página original
                </a>
              </div>

              {appData.missingFields.length > 0 && (
                <div className="flex items-center gap-2 rounded-lg border border-amber-800/70 bg-amber-950/40 px-3 py-2 text-xs text-amber-200">
                  <ShieldAlert className="h-4 w-4 shrink-0 text-amber-400" />
                  <span>
                    Pendências obrigatórias (RN008):{' '}
                    {appData.missingFields.join(', ')}
                  </span>
                </div>
              )}

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-300">
                    Currículo vinculado
                  </label>
                  <select
                    value={selectedResumeId}
                    onChange={(e) => setSelectedResumeId(e.target.value)}
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
                  >
                    {resumes.map((r) => (
                      <option key={r.id} value={r.id}>
                        v{r.version} — {r.originalFileName}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-300">
                    Modo de execução
                  </label>
                  <select
                    value={executionMode}
                    onChange={(e) => setExecutionMode(e.target.value)}
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
                  >
                    <option value="BROWSER_ASSISTED">BROWSER_ASSISTED (Playwright)</option>
                    <option value="MANUAL">MANUAL (Link original)</option>
                    <option value="API">API (Integração autorizada)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-300">
                  Carta de apresentação / Mensagem
                </label>
                <textarea
                  rows={6}
                  value={coverLetter}
                  onChange={(e) => setCoverLetter(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 p-3 text-sm text-white outline-none focus:border-emerald-500"
                />
              </div>

              {responses.length > 0 && (
                <div className="space-y-3">
                  <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                    Respostas às perguntas da vaga
                  </p>
                  {responses.map((resp, idx) => (
                    <div key={resp.questionKey}>
                      <label className="mb-1 block text-xs font-medium text-slate-300">
                        {resp.questionLabel}{' '}
                        {resp.isRequired && (
                          <span className="text-rose-400">*</span>
                        )}
                      </label>
                      <textarea
                        rows={2}
                        value={resp.answerText}
                        onChange={(e) => {
                          const next = [...responses];
                          next[idx] = { ...resp, answerText: e.target.value };
                          setResponses(next);
                        }}
                        className="w-full rounded-lg border border-slate-700 bg-slate-950 p-2.5 text-sm text-white"
                      />
                    </div>
                  ))}
                </div>
              )}

              <div className="flex flex-wrap gap-2 pt-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleSaveEdits()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-700 disabled:opacity-50"
                >
                  <Save className="h-3.5 w-3.5" />
                  Salvar edições
                </button>

                {appData.status === 'PENDING_REVIEW' && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleApprove()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Aprovar candidatura
                  </button>
                )}

                {appData.status === 'APPROVED' && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleSubmit()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-500 disabled:opacity-50"
                  >
                    <Send className="h-3.5 w-3.5" />
                    Executar envio aprovado
                  </button>
                )}

                {['DRAFT', 'PENDING_REVIEW', 'APPROVED', 'NEEDS_ACTION', 'FAILED'].includes(
                  appData.status,
                ) && (
                  <>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleRejectOrCancel('reject')}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-rose-800 px-3 py-2 text-xs text-rose-300 hover:bg-rose-950/60"
                    >
                      <XCircle className="h-3.5 w-3.5" />
                      Rejeitar
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleRejectOrCancel('cancel')}
                      className="rounded-lg border border-slate-700 px-3 py-2 text-xs text-slate-300 hover:bg-slate-800"
                    >
                      Cancelar
                    </button>
                  </>
                )}
              </div>

              {appData.status === 'NEEDS_ACTION' && (
                <div className="mt-4 rounded-lg border border-amber-800/70 bg-amber-950/30 p-4 space-y-3">
                  <p className="text-xs font-semibold text-amber-200">
                    Intervenção humana necessária: após concluir o envio no
                    navegador, informe o protocolo/referência de confirmação:
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <input
                      type="text"
                      value={confirmationRef}
                      onChange={(e) => setConfirmationRef(e.target.value)}
                      placeholder="Ex: PROTOCOLO-12345"
                      className="flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
                    />
                    <button
                      type="button"
                      disabled={busy || !confirmationRef.trim()}
                      onClick={() => void handleCompleteAssisted()}
                      className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
                    >
                      Confirmar envio
                    </button>
                  </div>
                </div>
              )}
            </Card>

            <Card>
              <h2 className="mb-3 text-sm font-semibold text-white">
                Histórico de eventos da candidatura
              </h2>
              <div className="divide-y divide-slate-800">
                {appData.logs.map((log) => (
                  <div
                    key={log.id}
                    className="flex flex-col gap-1 py-2.5 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <p className="text-xs text-slate-300">{log.message}</p>
                    <div className="flex items-center gap-2">
                      <Badge>{log.eventType}</Badge>
                      <span className="text-xs text-slate-500">
                        {new Date(log.createdAt).toLocaleString('pt-BR')}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          </>
        )}
      </div>
    </AppShell>
  );
}
