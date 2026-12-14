# Relatório de Testes — Job Search Agent

**Data:** 2026-12-14  
**Ambiente:** Node.js `v26.15.0`, PostgreSQL (Docker `:5432`), Redis (Docker `:6379`)

## 1. Build & Lint

- `pnpm -r build`: **PASSOU** (9/9 workspaces: `shared`, `database`, `ai`, `integrations`, `automation`, `api`, `worker`, `web`).
- `pnpm -r lint`: **PASSOU** (0 erros).

## 2. Testes Unitários (`pnpm -r test`)

| Pacote / App | Arquivos | Testes | Status |
|---|---|---|---|
| `@job-search/shared` | 3 | 7 | Passou |
| `@job-search/integrations` | 2 | 5 | Passou |
| `@job-search/ai` | 3 | 7 | Passou |
| `@job-search/automation` | 1 | 4 | Passou |
| `@job-search/api` | 11 | 39 | Passou |
| `@job-search/worker` | 7 | 10 | Passou |
| `@job-search/web` | 1 | 2 | Passou |

## 3. Testes de Integração Real (PostgreSQL + Redis)

- `@job-search/database` (`test:integration`): **1 arquivo, 2 testes passaram** (`integrity.integration.spec.ts` — `RN001` e unicidade de vaga por fonte).
- `@job-search/api` (`test:integration`): **7 arquivos, 7 testes passaram**:
  - `auth.integration.spec.ts` (registro, login cookie, isolamento, revogação por troca de senha, recuperação, logout)
  - `resumes.integration.spec.ts` (upload PDF/DOCX, versionamento, confirmação, download assinado, isolamento)
  - `search.integration.spec.ts` (configurações, fontes, pausa/retomada `RN015`, disparo BullMQ, isolamento)
  - `jobs.integration.spec.ts` (ingestão manual, deduplicação URL e cross-source, status, isolamento)
  - `analysis.integration.spec.ts` (análise vinculada ao currículo ativo `RN003`, persistência, isolamento)
  - `applications.integration.spec.ts` (preparação `DRAFT -> PENDING_REVIEW`, bloqueio `RN008`, aprovação com snapshot + concorrência dupla, invalidação `RN007`, cancelamento, isolamento)
  - `notifications.integration.spec.ts` (listagem, leitura, preferências)

## 4. Ressalvas de Cobertura

- Testes E2E de navegador completo contra UI Next.js (`apps/web`) em execução e testes com chave real `GEMINI_API_KEY` / `RESEND_API_KEY` dependem de provisionamento das credenciais e servidor web ativo na etapa de homologação final.
- `BrowserAssistedAdapter` foi validado contra servidor HTTP local com formulários de demonstração (`valid`, `captcha`, `expired`, `inconclusive`); o binário Chromium do Playwright (`npx playwright install chromium`) deve ser instalado no host antes de usar `BROWSER_ASSISTED` em produção.
