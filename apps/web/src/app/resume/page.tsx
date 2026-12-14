'use client';

import { useCallback, useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { Check, Download, FileUp, Save } from 'lucide-react';
import { AppShell } from '../../components/app-shell';
import {
  Badge,
  Card,
  EmptyState,
  ErrorState,
  LoadingState,
} from '../../components/ui';
import { ApiError, apiRequest, getApiBaseUrl } from '../../services/api';

interface ResumeItem {
  id: string;
  version: number;
  originalFileName: string;
  fileSizeBytes: number;
  isActive: boolean;
  confirmedAt: string | null;
  parsedJson?: unknown;
  createdAt: string;
}

interface ProfileData {
  headline: string | null;
  summary: string | null;
  targetRoles: string[];
  workModalities: string[];
  salaryMin: number | null;
  salaryMax: number | null;
  location: string | null;
}

export default function ResumeAndProfilePage() {
  const router = useRouter();
  const [resumes, setResumes] = useState<ResumeItem[]>([]);
  const [profile, setProfile] = useState<ProfileData>({
    headline: '',
    summary: '',
    targetRoles: [],
    workModalities: ['REMOTE'],
    salaryMin: null,
    salaryMax: null,
    location: '',
  });
  const [rolesText, setRolesText] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [resumeList, profileRes] = await Promise.all([
        apiRequest<ResumeItem[]>('/resumes'),
        apiRequest<ProfileData>('/profiles/me'),
      ]);
      setResumes(resumeList);
      setProfile(profileRes);
      setRolesText((profileRes.targetRoles ?? []).join(', '));
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        router.push('/login');
        return;
      }
      setError(err instanceof ApiError ? err.message : 'Erro ao carregar currículo');
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  async function handleFileUpload(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setNotice(null);
    try {
      const formData = new FormData();
      formData.append('file', file);
      await apiRequest('/resumes/upload', {
        method: 'POST',
        body: formData,
      });
      setNotice('Currículo enviado e versionado. Confirme os dados extraídos para ativar análises.');
      await loadData();
    } catch (err) {
      setNotice(err instanceof ApiError ? err.message : 'Falha no upload');
    } finally {
      setUploading(false);
      event.target.value = '';
    }
  }

  async function handleConfirmResume(resume: ResumeItem) {
    setNotice(null);
    try {
      const payload = resume.parsedJson
        ? {}
        : {
            parsedData: {
              headline: profile.headline || null,
              summary: profile.summary || null,
              location: profile.location || null,
              experiences: [],
              skills: [],
              education: [],
              certifications: [],
              languages: [],
              preferences: {
                desiredRoles: rolesText
                  .split(',')
                  .map((r) => r.trim())
                  .filter(Boolean),
                seniorityHints: [],
                workModalities: [],
                contractTypes: [],
              },
            },
          };
      await apiRequest(`/resumes/${resume.id}/confirm`, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      setNotice('Currículo confirmado e pronto para análise com Gemini.');
      await loadData();
    } catch (err) {
      setNotice(err instanceof ApiError ? err.message : 'Erro ao confirmar currículo');
    }
  }

  async function handleActivateResume(id: string) {
    setNotice(null);
    try {
      await apiRequest(`/resumes/${id}/activate`, { method: 'POST' });
      setNotice('Versão do currículo definida como ativa.');
      await loadData();
    } catch (err) {
      setNotice(err instanceof ApiError ? err.message : 'Erro ao ativar versão');
    }
  }

  async function handleSaveProfile(event: FormEvent) {
    event.preventDefault();
    setSavingProfile(true);
    setNotice(null);
    try {
      const targetRoles = rolesText
        .split(',')
        .map((r) => r.trim())
        .filter(Boolean);
      await apiRequest('/profiles/me', {
        method: 'PATCH',
        body: JSON.stringify({
          headline: profile.headline || undefined,
          summary: profile.summary || undefined,
          location: profile.location || undefined,
          targetRoles,
          salaryMin: profile.salaryMin || undefined,
          salaryMax: profile.salaryMax || undefined,
        }),
      });
      setNotice('Perfil profissional atualizado.');
      await loadData();
    } catch (err) {
      setNotice(err instanceof ApiError ? err.message : 'Erro ao salvar perfil');
    } finally {
      setSavingProfile(false);
    }
  }

  return (
    <AppShell
      title="Currículo & Perfil"
      subtitle="Gerencie versões de currículo (PDF/DOCX) e seu perfil profissional estruturado."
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
          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <div className="mb-4 flex items-center justify-between">
                <div>
                  <h2 className="text-base font-semibold text-white">
                    Versões de currículo
                  </h2>
                  <p className="text-xs text-slate-400">
                    Envie PDF ou DOCX. Os dados originais nunca são alterados pela IA.
                  </p>
                </div>
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-500">
                  <FileUp className="h-3.5 w-3.5" />
                  {uploading ? 'Enviando...' : 'Upload PDF/DOCX'}
                  <input
                    type="file"
                    accept=".pdf,.docx"
                    disabled={uploading}
                    onChange={(e) => void handleFileUpload(e)}
                    className="hidden"
                  />
                </label>
              </div>

              {resumes.length === 0 ? (
                <EmptyState
                  title="Nenhum currículo enviado"
                  description="Faça upload de um arquivo PDF ou DOCX para começar."
                />
              ) : (
                <div className="space-y-3">
                  {resumes.map((res) => (
                    <div
                      key={res.id}
                      className="flex flex-col gap-2 rounded-lg border border-slate-800 bg-slate-950/60 p-3.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <p className="text-sm font-medium text-white">
                            v{res.version} — {res.originalFileName}
                          </p>
                          <p className="text-xs text-slate-400">
                            {(res.fileSizeBytes / 1024).toFixed(1)} KB •{' '}
                            {new Date(res.createdAt).toLocaleDateString('pt-BR')}
                          </p>
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {res.isActive && <Badge tone="emerald">Ativo</Badge>}
                          {res.confirmedAt ? (
                            <Badge tone="sky">Confirmado</Badge>
                          ) : (
                            <Badge tone="amber">Aguardando confirmação</Badge>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-2 pt-1">
                        {!res.isActive && (
                          <button
                            type="button"
                            onClick={() => void handleActivateResume(res.id)}
                            className="rounded-md border border-slate-700 px-2.5 py-1 text-xs text-slate-200 hover:bg-slate-800"
                          >
                            Definir como ativo
                          </button>
                        )}
                        {!res.confirmedAt && (
                          <button
                            type="button"
                            onClick={() => void handleConfirmResume(res)}
                            className="inline-flex items-center gap-1 rounded-md bg-sky-700 px-2.5 py-1 text-xs font-medium text-white hover:bg-sky-600"
                          >
                            <Check className="h-3 w-3" />
                            Confirmar dados
                          </button>
                        )}
                        <a
                          href={`${getApiBaseUrl()}/resumes/${res.id}/download`}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 rounded-md border border-slate-700 px-2.5 py-1 text-xs text-slate-300 hover:bg-slate-800"
                        >
                          <Download className="h-3 w-3" />
                          Download
                        </a>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </Card>

            <Card>
              <h2 className="mb-4 text-base font-semibold text-white">
                Perfil profissional
              </h2>
              <form onSubmit={(e) => void handleSaveProfile(e)} className="space-y-4">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-300">
                    Título / Headline
                  </label>
                  <input
                    type="text"
                    value={profile.headline ?? ''}
                    onChange={(e) =>
                      setProfile({ ...profile, headline: e.target.value })
                    }
                    placeholder="Product Owner Sênior"
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white outline-none focus:border-emerald-500"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-300">
                    Cargos-alvo (separados por vírgula)
                  </label>
                  <input
                    type="text"
                    value={rolesText}
                    onChange={(e) => setRolesText(e.target.value)}
                    placeholder="Product Owner, Product Manager"
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white outline-none focus:border-emerald-500"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-300">
                      Salário mínimo (R$)
                    </label>
                    <input
                      type="number"
                      value={profile.salaryMin ?? ''}
                      onChange={(e) =>
                        setProfile({
                          ...profile,
                          salaryMin: e.target.value ? Number(e.target.value) : null,
                        })
                      }
                      className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white outline-none focus:border-emerald-500"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-300">
                      Salário máximo (R$)
                    </label>
                    <input
                      type="number"
                      value={profile.salaryMax ?? ''}
                      onChange={(e) =>
                        setProfile({
                          ...profile,
                          salaryMax: e.target.value ? Number(e.target.value) : null,
                        })
                      }
                      className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white outline-none focus:border-emerald-500"
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-300">
                    Localização
                  </label>
                  <input
                    type="text"
                    value={profile.location ?? ''}
                    onChange={(e) =>
                      setProfile({ ...profile, location: e.target.value })
                    }
                    placeholder="São Paulo, SP"
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white outline-none focus:border-emerald-500"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-300">
                    Resumo profissional
                  </label>
                  <textarea
                    rows={4}
                    value={profile.summary ?? ''}
                    onChange={(e) =>
                      setProfile({ ...profile, summary: e.target.value })
                    }
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white outline-none focus:border-emerald-500"
                  />
                </div>

                <button
                  type="submit"
                  disabled={savingProfile}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
                >
                  <Save className="h-3.5 w-3.5" />
                  {savingProfile ? 'Salvando...' : 'Salvar perfil'}
                </button>
              </form>
            </Card>
          </div>
        )}
      </div>
    </AppShell>
  );
}
