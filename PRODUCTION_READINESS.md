# Relatório de Prontidão para Produção — Job Search Agent

**Data:** 2026-12-14  
**Status:** **PRONTO PARA APROVAÇÃO DE DEPLOY** (nenhuma publicação foi executada ainda; aguardando autorização explícita do usuário).

---

## 1. Checklist de Prontidão

- [x] **Frontend (`apps/web`):** Build Next.js 15 verde (`apps/web/Dockerfile` pronto com `pnpm@12.28.0` e `ARG NEXT_PUBLIC_API_URL`).
- [x] **API (`apps/api`):** Build NestJS 11 verde, `GET /health` ativo, rate limit Redis, webhook de alertas e cookie `HttpOnly` (`apps/api/Dockerfile` pronto com `pnpm@12.28.0`).
- [x] **Worker (`apps/worker`):** Build BullMQ + Playwright + IMAP verde, schedulers de busca (2h), resumo diário (18h `America/Sao_Paulo`), ingestão de alertas via IMAP (`imapflow`/`mailparser`), rate-limit na fila `job-analysis` (`10` req/`60000ms` com backoff exponencial) e sem retry automático em envios inconclusivos (`apps/worker/Dockerfile` pronto com `pnpm@12.28.0`).
- [x] **PostgreSQL & Redis:** `docker-compose.prod.yml` com bind local `127.0.0.1`, volumes persistentes e `healthcheck`.
- [x] **Storage privado:** Arquivos salvos fora de `public/` com tokens HMAC e `Cache-Control: private, no-store`.
- [x] **Backups & Migrations:** `scripts/backup-postgres.sh`, `scripts/restore-postgres.sh` e `prisma migrate deploy`.
- [x] **Segredos fora do código:** Verificado via varredura (`NO_SECRETS_FOUND`).
- [x] **Dependências críticas (`adm-zip`, `postcss`, `uuid`) atualizadas:** `pnpm audit --prod` reduzido para `1` advisory restante (`zod < 4.6.6`, mitigado por `.max(...)` nos schemas).
- [ ] **Variáveis de produção no ambiente alvo:** Configurar `JWT_SECRET`, `AUTH_SECRET`, `GEMINI_API_KEY`, `GEMINI_MODEL=gemini-3.5-flash-lite`, `JOB_ANALYSIS_RATE_LIMIT_MAX=10`, `JOB_ANALYSIS_RATE_LIMIT_DURATION_MS=60000`, `RESEND_API_KEY`, `EMAIL_FROM`, `APP_URL`, `API_URL`, `NEXT_PUBLIC_API_URL` (HTTPS), e opcionalmente ingestão automática (`IMAP_ENABLED`, `IMAP_HOST`, `IMAP_PORT`, `IMAP_USER`, `IMAP_PASS`, `IMAP_MAILBOX`, `IMAP_USER_EMAIL`, `EMAIL_INGEST_WEBHOOK_SECRET`).

---

## 2. Plano de Publicação (Aguardando Aprovação)

1. Provisionar `.env` de produção no servidor com segredos fortes e URLs HTTPS.
2. Subir PostgreSQL e Redis via `docker compose -f docker-compose.prod.yml up -d`.
3. Executar backup inicial (`./scripts/backup-postgres.sh`) e aplicar migrations (`pnpm --filter @job-search/database prisma migrate deploy`).
4. Subir API (`:3001`), Worker (nativo no host se `BROWSER_ASSISTED` com GUI for usado, ou via container) e Web (`:3000`) atrás de proxy reverso HTTPS (Caddy/Nginx).
5. Validar `GET /health` (`api`, `database`, `redis`, `worker` = `up`) e fluxo de login + aprovação.

---

## 3. Procedimento de Rollback

1. Pausar automação via dashboard (`/settings`) ou `PATCH /automation/config` (`{ "isPaused": true }`).
2. Parar processos `web`, `api` e `worker` e restaurar release/commit anterior.
3. Caso alguma migration tenha sido aplicada com erro, restaurar o snapshot pré-deploy com `./scripts/restore-postgres.sh backups/<arquivo>.sql.gz`.
4. Revalidar `GET /health` antes de retomar a automação.
