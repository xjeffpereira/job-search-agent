# Relatório de Homologação — Job Search Agent (MVP v1.0)

**Data:** 2026-12-14  
**Status Geral:** **APROVADO PARA PRÉ-PRODUÇÃO COM RESSALVAS OPERACIONAIS** (chaves externas `GEMINI_API_KEY` e `RESEND_API_KEY` não configuradas neste ambiente local; dependências transitivas reportadas no `pnpm audit`).

---

## 1. Classificação dos Requisitos e Regras de Negócio

| Domínio / Regra | Classificação | Evidência no Código e Testes |
|---|---|---|
| Arquitetura Monorepo (`apps/web`, `apps/api`, `apps/worker`, `packages/*`) | **Implementado** | `pnpm -r build`, `pnpm -r lint`, `pnpm -r test` verdes |
| Banco PostgreSQL + Prisma (17 modelos + 3 índices parciais únicos) | **Implementado** | `packages/database/prisma/schema.prisma`, `integrity.integration.spec.ts` (2/2) |
| Autenticação (`scrypt`, `HttpOnly` cookie, `tokenVersion`, rate limit Redis) | **Implementado** | `apps/api/src/modules/auth/*`, `auth.integration.spec.ts` (1/1) |
| Upload PDF/DOCX, storage privado HMAC, parser Gemini e versionamento | **Implementado** | `apps/api/src/modules/resumes/*`, `resumes.integration.spec.ts` (1/1) |
| Configuração de buscas, fontes autorizadas e pausa (`RN015`) | **Implementado** | `apps/api/src/modules/search/*`, `search.integration.spec.ts` (1/1) |
| Motor de busca (adaptadores Tier 1/2, normalização, deduplicação, ingestão manual) | **Implementado** | `packages/integrations/*`, `jobs.integration.spec.ts` (1/1) |
| Análise IA Gemini (`RN003` vinculada à versão do currículo, `RN012` sem invenção) | **Implementado** | `packages/ai/*`, `analysis.integration.spec.ts` (1/1) |
| Preparação, aprovação explícita (`RN006`), snapshot imutável (`RN007`), bloqueio campos (`RN008`), unicidade (`RN001`) | **Implementado** | `apps/api/src/modules/applications/*`, `applications.integration.spec.ts` (1/1) |
| Automação Playwright (`BROWSER_ASSISTED`, `MANUAL`, `API`), detecção CAPTCHA/MFA (`RN011`), sem auto-retry inconclusivo (`RN009`/`RN010`) | **Implementado** | `packages/automation/*`, `automation.spec.ts`, `submit.processor.spec.ts` (Chromium binário opcional no host) |
| Notificações Dashboard + Resend + Resumo diário 18h `America/Sao_Paulo` | **Implementado** | `apps/api/src/modules/notifications/*`, `notifications.integration.spec.ts` (1/1), `daily-summary.scheduler.spec.ts` |
| Dashboard completo Next.js (11 rotas reais conectadas à API) | **Implementado** | `apps/web/src/app/**` (`next build` verde) |
| Integrações reais externas (`GEMINI_API_KEY`, `RESEND_API_KEY`) | **Parcial (Env)** | Serviços validados com mocks e contratos reais; aguardando chaves de produção no `.env` |

---

## 2. Verificação de Regras Críticas

- **Nenhum caminho de envio sem aprovação (`RN006`/`RN007`):** `submit.processor.ts` e `ApplicationsService.submitApplication` validam `status === 'APPROVED'` e recalculam `approvedContentHash` antes de reivindicar atomicamente (`updateMany`).
- **Bloqueio de duplicidade (`RN001`):** Índice parcial único `applications_one_active_per_job_idx` no PostgreSQL + verificação no serviço e worker.
- **Sem falsas confirmações (`RN009`/`RN010`):** Resultados sem confirmação explícita entram em `NEEDS_ACTION` com `INCONCLUSIVE_RESULT` e `attempts: 1` no BullMQ.
- **Integridade de currículo (`RN012`):** `resumes` armazena arquivo original e texto extraído sem mutação pela IA; análise vinculada a `resumeId` e `resumeVersion` (`RN003`).
