'use client';

import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { Lock, UserPlus } from 'lucide-react';
import { ApiError, apiRequest } from '../../services/api';

export default function LoginPage() {
  const router = useRouter();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [acceptLgpdConsent, setAcceptLgpdConsent] = useState(true);
  const [acceptAiDisclosure, setAcceptAiDisclosure] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setLoading(true);
    setError(null);
    try {
      if (mode === 'login') {
        await apiRequest('/auth/login', {
          method: 'POST',
          body: JSON.stringify({ email, password }),
        });
      } else {
        await apiRequest('/auth/register', {
          method: 'POST',
          body: JSON.stringify({
            name,
            email,
            password,
            acceptLgpdConsent,
            acceptAiDisclosure,
          }),
        });
      }
      router.push('/');
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : 'Falha ao autenticar usuário',
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-950 p-6">
      <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900/80 p-7 shadow-xl">
        <div className="mb-6">
          <p className="text-xs font-semibold uppercase tracking-wider text-emerald-400">
            Job Search Agent
          </p>
          <h1 className="mt-1 text-2xl font-bold text-white">
            {mode === 'login' ? 'Acessar painel' : 'Criar conta'}
          </h1>
          <p className="mt-1 text-xs text-slate-400">
            Autenticação via sessão segura HttpOnly Cookie.
          </p>
        </div>

        <div className="mb-5 grid grid-cols-2 gap-2 rounded-lg bg-slate-950 p-1">
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setError(null);
            }}
            className={`flex items-center justify-center gap-1.5 rounded-md py-2 text-xs font-medium ${
              mode === 'login'
                ? 'bg-emerald-600 text-white'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Lock className="h-3.5 w-3.5" />
            Entrar
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('register');
              setError(null);
            }}
            className={`flex items-center justify-center gap-1.5 rounded-md py-2 text-xs font-medium ${
              mode === 'register'
                ? 'bg-emerald-600 text-white'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <UserPlus className="h-3.5 w-3.5" />
            Cadastrar
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          {mode === 'register' && (
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">
                Nome completo
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Maria Silva"
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white outline-none focus:border-emerald-500"
              />
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-300">
              E-mail
            </label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="voce@exemplo.com"
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white outline-none focus:border-emerald-500"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-300">
              Senha
            </label>
            <input
              type="password"
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Mínimo 8 caracteres"
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white outline-none focus:border-emerald-500"
            />
          </div>

          {mode === 'register' && (
            <div className="space-y-2 text-xs text-slate-300">
              <label className="flex items-start gap-2">
                <input
                  type="checkbox"
                  checked={acceptLgpdConsent}
                  onChange={(e) => setAcceptLgpdConsent(e.target.checked)}
                  required
                  className="mt-0.5 accent-emerald-500"
                />
                <span>Aceito o tratamento dos meus dados pessoais (LGPD).</span>
              </label>
              <label className="flex items-start gap-2">
                <input
                  type="checkbox"
                  checked={acceptAiDisclosure}
                  onChange={(e) => setAcceptAiDisclosure(e.target.checked)}
                  required
                  className="mt-0.5 accent-emerald-500"
                />
                <span>
                  Estou ciente do envio controlado de dados ao Gemini para análise
                  e preparação.
                </span>
              </label>
            </div>
          )}

          {error && (
            <div className="rounded-lg border border-rose-800 bg-rose-950/50 px-3 py-2 text-xs text-rose-200">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-lg bg-emerald-600 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-500 disabled:opacity-60"
          >
            {loading
              ? 'Processando...'
              : mode === 'login'
                ? 'Entrar'
                : 'Criar conta e continuar'}
          </button>
        </form>
      </div>
    </div>
  );
}
