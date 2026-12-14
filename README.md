# Job Search Agent (v1.0.0)

Aplicação web de uso individual para busca inteligente de vagas, análise de compatibilidade com Google Gemini e gerenciamento semiautomático de candidaturas com aprovação humana obrigatória.

## Garantias de Segurança e Conformidade

- **Aprovação humana obrigatória (`RN006`):** nenhuma candidatura é enviada automaticamente sem revisão e confirmação explícita do usuário.
- **Snapshot imutável (`RN007`):** a aprovação gera um hash `SHA-256` sobre o conteúdo aprovado; qualquer edição posterior invalida a aprovação anterior.
- **Automação segura (`RN011`):** nunca realiza scraping proibido nem contorna CAPTCHA/MFA — ao detectar proteção ou ambiguidade, pausa em `NEEDS_ACTION` e aguarda intervenção humana.
- **Fidelidade ao currículo (`RN012`):** o extrator e o redator de candidaturas não inventam experiências, certificações, idiomas ou habilidades ausentes no perfil confirmado, nem alteram faixa salarial/senioridade na confirmação.

## Arquitetura do Monorepositório

- `apps/web`: Dashboard web (Next.js 15 + TypeScript + Tailwind CSS)
- `apps/api`: API REST e regras de negócio (NestJS 11 + TypeScript)
- `apps/worker`: Filas assíncronas e agendamentos (BullMQ + Redis + IMAP + Playwright)
- `packages/database`: Prisma ORM, schema e migrations PostgreSQL
- `packages/shared`: Tipos de domínio, schemas Zod e utilitários determinísticos
- `packages/ai`: Contratos, validação estrita e cliente Google Gemini (`@google/genai`)
- `packages/integrations`: Adaptadores independentes de fontes de vagas (`Greenhouse`, `Lever`, `RSS`, parser de alertas de e-mail)
- `packages/automation`: Guards de pré-envio (incl. proteção SSRF) e engine Playwright (`BROWSER_ASSISTED` / `MANUAL` / `API`)

## Funcionalidades do MVP v1.0.0

- **Currículo e Perfil Estruturado:** upload de PDF/DOCX fora de `public/`, extração estruturada via Google Gemini (`gemini-3.5-flash-lite`), reprocessamento e confirmação explícita do perfil profissional.
- **Coleta em ATS Públicos (`CAREER_SITE`):** integração oficial com boards públicos no Greenhouse, Lever e feeds RSS/Atom configuráveis por usuário.
- **Ingestão Automática de Alertas de E-mail:** suporte a alertas do LinkedIn, Indeed (incl. `br.indeed.com`), Gupy, InfoJobs e Glassdoor via:
  - polling automático IMAP no Worker (`imapflow` + `mailparser`);
  - webhook autenticado (`POST /webhooks/email-alerts` com header `x-email-ingest-secret`);
  - colagem/importação manual pelo painel (`POST /jobs/ingest-email`).
- **Análise de Compatibilidade com Gemini:** score ponderado por requisitos, pontos fortes, gaps e recomendação com rate-limit configurável na fila `job-analysis` (`10` req/`60s`) e backoff exponencial (`3` tentativas, base `15s`).
- **Preparação e Envio Assistido:** geração de rascunhos com verificação de integridade `SHA-256`, bloqueio de campos obrigatórios ausentes (`RN008`), e envio via Playwright (`BROWSER_ASSISTED`), `API` ou `MANUAL`.
- **Notificações e Resumo Diário:** alertas no dashboard, envio opcional por e-mail via Resend e resumo diário às 18:00 (`America/Sao_Paulo`).

## Pré-requisitos

- **Node.js** `>= 22` (`v26.15.0` validado)
- **`pnpm`** `12+` (`pnpm@12.28.0`)
- **Docker** e **Docker Compose** (PostgreSQL 16 + Redis 7)
- **Chromium do Playwright** (para modo `BROWSER_ASSISTED`)

## Setup Local

1. Copie o template de variáveis de ambiente (nunca comite o `.env`):
   ```bash
   cp .env.example .env
   ```
2. Suba PostgreSQL e Redis via Docker Compose:
   ```bash
   docker compose up -d
   ```
3. Instale as dependências e compile os pacotes:
   ```bash
   pnpm install
   pnpm build
   ```
4. Execute as migrations e o seed inicial:
   ```bash
   pnpm db:migrate
   pnpm db:seed
   ```
5. Instale o navegador Chromium para o modo assistido:
   ```bash
   pnpm --filter @job-search/automation exec playwright install chromium
   ```
6. Inicie API (`:3001`), Worker e Web (`:3000`):
   ```bash
   pnpm dev
   ```

## Variáveis de Ambiente

Todas as variáveis suportadas estão documentadas sem segredos em [`.env.example`](./.env.example). Principais grupos:

| Grupo | Variáveis principais | Finalidade |
| :--- | :--- | :--- |
| **Aplicação** | `NODE_ENV`, `APP_URL`, `API_URL`, `NEXT_PUBLIC_API_URL`, `TZ` | URLs locais/HTTPS e fuso horário |
| **Banco e Fila** | `DATABASE_URL`, `REDIS_URL` | PostgreSQL e BullMQ/Redis |
| **Autenticação** | `JWT_SECRET`, `AUTH_SECRET` | Assinatura de sessão e cookies `HttpOnly` |
| **IA (Gemini)** | `GEMINI_API_KEY`, `GEMINI_MODEL`, `JOB_ANALYSIS_RATE_LIMIT_MAX`, `JOB_ANALYSIS_RATE_LIMIT_DURATION_MS` | Extração, análise de vagas e controle de cota |
| **E-mail (Resend)** | `RESEND_API_KEY`, `EMAIL_FROM`, `DAILY_SUMMARY_HOUR` | Notificações e resumo diário às 18h |
| **Ingestão IMAP / Webhook** | `IMAP_ENABLED`, `IMAP_HOST`, `IMAP_PORT`, `IMAP_USER`, `IMAP_PASS`, `IMAP_MAILBOX`, `IMAP_USER_EMAIL`, `IMAP_POLL_INTERVAL_MINUTES`, `EMAIL_INGEST_WEBHOOK_SECRET` | Coleta automática de alertas de portais por e-mail |
| **Automação e Storage** | `STORAGE_PATH`, `AUTOMATION_ENABLED`, `AUTOMATION_MODE`, `MAX_APPLICATIONS_PER_DAY` | Armazenamento privado e limites de submissão |

## Scripts Principais

- `pnpm dev`: compila pacotes internos (`predev`) e inicia `api`, `worker` e `web`
- `pnpm build`: compila todos os pacotes e aplicações do monorepo
- `pnpm test`: executa os testes unitários com Vitest em todo o monorepo
- `pnpm test:integration`: executa as suítes HTTP de integração da API (com PostgreSQL e Redis)
- `pnpm lint`: executa ESLint em todo o workspace
- `pnpm db:migrate`: executa `prisma migrate dev` em `@job-search/database`
- `pnpm db:seed`: executa o seed de desenvolvimento
- `pnpm auth:reset-password`: utilitário CLI para redefinição segura de senha local

## Documentação

- **Produto e Requisitos:** [`docs/PRD.md`](./docs/PRD.md) · [`docs/REQUIREMENTS.md`](./docs/REQUIREMENTS.md) · [`docs/ROADMAP.md`](./docs/ROADMAP.md)
- **Arquitetura, Dados e Integrações:** [`docs/ARCHITECTURE.md`](./docs/ARCHITECTURE.md) · [`docs/DATABASE.md`](./docs/DATABASE.md) · [`docs/INTEGRATIONS.md`](./docs/INTEGRATIONS.md)
- **Segurança e Homologação:** [`docs/SECURITY.md`](./docs/SECURITY.md) · [`RELATORIO_HOMOLOGACAO.md`](./RELATORIO_HOMOLOGACAO.md) · [`RELATORIO_SEGURANCA.md`](./RELATORIO_SEGURANCA.md) · [`TEST_REPORT.md`](./TEST_REPORT.md)
- **Operação e Release:** [`DEPLOYMENT.md`](./DEPLOYMENT.md) · [`PRODUCTION_READINESS.md`](./PRODUCTION_READINESS.md) · [`CHANGELOG.md`](./CHANGELOG.md)
