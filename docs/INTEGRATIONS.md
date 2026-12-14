# Estratégia de Integrações — Job Search Agent

## 1. Princípio Fundamental

Cada fonte de vagas e plataforma de candidatura possui um **adaptador independente** em `packages/integrations`, separando sempre duas capacidades distintas:
1. **Busca disponível (`searchAvailable`):** o sistema consegue localizar e normalizar oportunidades por meios autorizados.
2. **Candidatura disponível (`applyMode`):** o sistema executa por `API` (oficialmente autorizada), `BROWSER_ASSISTED` (preenchimento assistido com supervisão humana) ou `MANUAL` (abertura do link oficial).

**Regra absoluta:** não implementar scraping proibido, bypass de CAPTCHA, MFA ou qualquer mecanismo de proteção das plataformas.

---

## 2. Estratégia em 2 Tiers para Fontes de Vagas

### Tier 1 — Busca Real e Autorizada no MVP (Prioridade imediata)
Fontes que fornecem APIs públicas documentadas, feeds estruturados ou ingestão direta iniciada pelo usuário:

| Fonte / Mecanismo | Método de integração | Busca | Candidatura | Observações |
| :--- | :--- | :---: | :---: | :--- |
| **Greenhouse (Boards públicos)** | JSON API pública oficial (`boards-api.greenhouse.io`) | Sim | `API` (quando board habilita) / `BROWSER_ASSISTED` | Amplamente usado por empresas de tecnologia |
| **Lever (Postings API)** | JSON API pública oficial (`api.lever.co/v0/postings`) | Sim | `BROWSER_ASSISTED` / `MANUAL` | Dados estruturados com localidade e modalidade |
| **Ashby / Workable (Boards públicos)** | Endpoints JSON públicos / feeds de carreiras | Sim | `BROWSER_ASSISTED` / `MANUAL` | Cobertura adicional de startups e empresas remotas |
| **Feeds RSS / Atom e Repositórios Públicos BR** | Parser XML/RSS/JSON oficial (ex.: repositórios públicos de vagas tech no Brasil) | Sim | `MANUAL` / `BROWSER_ASSISTED` | Excelente cobertura para Product Owner / Analista no Brasil |
| **Ingestão por URL Manual** | Usuário cola a URL da vaga no app | Sim (sob demanda) | `BROWSER_ASSISTED` / `MANUAL` | Permite analisar qualquer vaga com Gemini imediatamente |
| **Alertas de E-mail Encaminhados** | Parser de alertas oficiais enviados pelo usuário (LinkedIn, Gupy, Indeed, InfoJobs) | Sim | `BROWSER_ASSISTED` / `MANUAL` | Aproveita notificações legítimas das plataformas |

### Tier 2 — Plataformas com Restrições Documentadas
Nenhuma das plataformas abaixo oferece API pública irrestrita para candidatos individuais automatizarem buscas e envios pessoais; suas APIs oficiais são voltadas a parceiros B2B/recrutadores:

| Plataforma | Referência oficial | Estratégia no MVP |
| :--- | :--- | :--- |
| **Gupy** | `https://developers.gupy.io/` | Adaptador declara limitações de API pública para candidato; suportar ingestão via URL manual / alertas e fluxo `BROWSER_ASSISTED` / `MANUAL` (e API pública apenas se credencial autorizada estiver configurada) |
| **LinkedIn** | `https://learn.microsoft.com/en-us/linkedin/` | Sem scraping; suportar ingestão via alerta de e-mail / URL oficial e abertura `MANUAL` ou `BROWSER_ASSISTED` com usuário logado |
| **Indeed** | `https://docs.indeed.com/` | Validar programas autorizados; sem scraping; fallback `MANUAL` / `BROWSER_ASSISTED` |
| **InfoJobs** | Documentação oficial do parceiro | Validar permissões disponíveis; fallback `MANUAL` / `BROWSER_ASSISTED` |
| **Glassdoor** | Documentação oficial do parceiro | Validar disponibilidade de fonte autorizada; fallback `MANUAL` |
| **Sites de empresas** | JSON-LD (`JobPosting`), feeds públicos ou adaptadores específicos | Priorizar dados estruturados públicos e páginas de carreira oficiais |

---

## 3. Contratos TypeScript dos Adaptadores

### 3.1 Contrato de Fonte de Vagas (`JobSourceAdapter`)

```typescript
export interface SourceCapabilities {
  provider: string;
  tier: 'TIER_1_AUTHORIZED' | 'TIER_2_ASSISTED' | 'TEST_MOCK';
  available: boolean;
  integrationMethod: 'OFFICIAL_API' | 'PUBLIC_FEED' | 'USER_INGESTION' | 'ASSISTED_ONLY' | 'MOCK';
  requiresAuth: boolean;
  searchAvailable: boolean;
  applyMode: 'API' | 'BROWSER_ASSISTED' | 'MANUAL';
  limitations: string[];
  lastSyncAt: Date | null;
}

export interface JobSourceAdapter {
  getCapabilities(): SourceCapabilities;
  fetchJobs(criteria: NormalizedSearchCriteria): Promise<NormalizedJobPayload[]>;
}
```

### 3.2 Contrato de Candidatura (`JobApplicationAdapter`)

```typescript
export interface JobApplicationAdapter {
  provider: string;
  mode: 'API' | 'BROWSER_ASSISTED' | 'MANUAL';

  checkAvailability(jobUrl: string): Promise<boolean>;

  prepareApplication(
    job: JobRecord,
    profile: ConfirmedProfile
  ): Promise<ApplicationDraftPayload>;

  submitApplication(
    application: ApprovedApplicationSnapshot
  ): Promise<SubmissionResult>;
}
```

### 3.3 Política para Adaptadores `MOCK`
- Adaptadores de demonstração/teste (incluindo formulários HTML locais para validar Playwright) devem declarar `tier: 'TEST_MOCK'` e `integrationMethod: 'MOCK'`.
- Em `NODE_ENV=production`, adaptadores `TEST_MOCK` ficam bloqueados por padrão e nunca são contabilizados como integração real de produção na homologação.

---

## 4. Integrações Auxiliares

### Google Gemini API (`packages/ai`)
- **Referência:** `https://ai.google.dev/gemini-api/docs`
- **Uso:** `Resume Parser` (PDF multimodal nativo e texto DOCX via `mammoth`), `Job Analyzer + Classifier` (Structured Outputs) e `Application Writer + Quality Validator`.
- **Resiliência:** timeout configurável por chamada, retry com backoff para erros transitórios (429/503) e validação obrigatória de resposta com Zod.

### Resend (`apps/worker` / `apps/api`)
- **Uso:** envio de alertas imediatos (nova vaga ≥ 75%, aprovação pendente, envio confirmado, falha/`NEEDS_ACTION`) e resumo diário às 18:00 (`America/Sao_Paulo`).
- **Resiliência:** falha na API do Resend é registrada em `notifications.emailError` e nos logs, **nunca** bloqueando busca, análise ou atualização do dashboard.

---

## 5. Ingestão Automática de Alertas de E-mail e Rate-Limit de Análise

### 5.1 Parser Multi-Portal (`packages/integrations/src/email-alerts/parser.ts`)
- Extrai e normaliza URLs oficiais de vagas a partir de e-mails de alerta sem recorrer a scraping proibido das plataformas.
- Portais suportados com canonicalização de URL e deduplicação por plataforma: **LinkedIn**, **Indeed** (incluindo `br.indeed.com`), **Gupy**, **InfoJobs** e **Glassdoor**.
- E-mails que não contenham links válidos de vaga (como newsletters editoriais) são ignorados com segurança.

### 5.2 Três Canais de Ingestão
1. **Polling IMAP automático (`apps/worker/src/schedulers/imap-alerts.scheduler.ts`):** quando `IMAP_ENABLED=true`, conecta periodicamente via `imapflow` + `mailparser`, lê mensagens não lidas na caixa configurada (`IMAP_MAILBOX`), ingere vagas novas no banco e enfileira análise no BullMQ (marcando como `\Seen` apenas e-mails que geraram vagas processadas).
2. **Webhook autenticado (`POST /webhooks/email-alerts`):** recebe alertas encaminhados por serviços externos (ex.: Cloudflare Email Workers / Zapier / n8n), protegido via cabeçalho `x-email-ingest-secret` comparado em tempo constante (`crypto.timingSafeEqual`) contra `EMAIL_INGEST_WEBHOOK_SECRET`.
3. **Importação manual pelo painel (`POST /jobs/ingest-email`):** permite ao usuário autenticado colar o conteúdo de um alerta na tela de vagas para extração e análise imediatas.

### 5.3 Controle de Taxa e Retentativas na Fila `job-analysis`
- O worker `job-analysis` executa com `concurrency: 1` e `limiter` BullMQ configurável por `JOB_ANALYSIS_RATE_LIMIT_MAX` (`10` por padrão) e `JOB_ANALYSIS_RATE_LIMIT_DURATION_MS` (`60000` ms por padrão), evitando rajadas acima da cota gratuita do Gemini.
- Todos os produtores (`search.processor.ts`, `imap-alerts.scheduler.ts` e `JobAnalysisQueueService`) enfileiram com `attempts: 3` e backoff exponencial base `15000` ms para tolerar respostas transitórias `429`/`503`.
