# Guia de Implantação e Operação — Job Search Agent

## 1. Arquitetura de Execução

- **PostgreSQL 16 + Redis 7:** executados via `docker compose up -d`.
- **API NestJS (`apps/api`, porta `3001`):** execução nativa no host Linux.
- **Worker BullMQ + Playwright (`apps/worker`):** execução nativa no host Linux (permite abrir janela GUI no modo `BROWSER_ASSISTED`).
- **Frontend Next.js (`apps/web`, porta `3000`):** execução nativa no host Linux (`next start`).

## 2. Pré-requisitos

1. Node.js `>= 22` (`v26.15.0` validado) e `pnpm >= 10`.
2. Docker e Docker Compose para PostgreSQL e Redis.
3. Binário Chromium do Playwright para `BROWSER_ASSISTED`:
   `pnpm --filter @job-search/automation exec playwright install chromium`

## 3. Variáveis de Ambiente Obrigatórias

Consultar `.env`. Em produção, definir valores fortes e privados para:
- `DATABASE_URL`, `REDIS_URL`
- `JWT_SECRET`, `AUTH_SECRET` (mín. 32 caracteres aleatórios)
- `APP_URL`, `API_URL`, `NEXT_PUBLIC_API_URL` (HTTPS em produção)
- `GEMINI_API_KEY`, `RESEND_API_KEY`, `EMAIL_FROM`
- `STORAGE_PATH` (diretório privado persistente)

## 4. Migrações e Inicialização

```bash
docker compose up -d
pnpm install --frozen-lockfile
pnpm --filter @job-search/database prisma migrate deploy
pnpm -r build
```
