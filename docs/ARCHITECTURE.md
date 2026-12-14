# Arquitetura Técnica — Job Search Agent

## 1. Organização do Monorepositório

O projeto utiliza **pnpm workspaces** com separação estrita entre aplicações executáveis (`apps/*`) e bibliotecas de domínio/infraestrutura (`packages/*`).

```text
job-search-agent/
├── apps/
│   ├── web/                    # Frontend Next.js (App Router) + Tailwind + shadcn/ui
│   ├── api/                    # Backend NestJS (REST API, Auth, Regras de Negócio)
│   └── worker/                 # Consumidor BullMQ, agendamentos e executor Playwright
├── packages/
│   ├── database/               # Schema Prisma, migrations, client e seed
│   ├── shared/                 # Tipos TypeScript, schemas Zod, constantes e utilitários
│   ├── ai/                     # Cliente Google Gemini, prompts, schemas e parsers
│   ├── integrations/           # Adaptadores de fontes de vagas e envio (Tier 1 e Tier 2)
│   └── automation/             # Engine Playwright (BROWSER_ASSISTED / MANUAL / API)
├── docs/                       # Documentação arquitetural e homologação
├── storage/                    # Storage local privado (ignorado no Git)
├── GEMINI.md
├── docker-compose.yml          # PostgreSQL + Redis
├── package.json
├── pnpm-workspace.yaml
├── .env.example
└── .gitignore
```

### Matriz de responsabilidades e dependências

| Pacote / App | Responsabilidade | Pode importar de |
| :--- | :--- | :--- |
| `apps/web` | Interface web, validação de formulários, consumo da API | `packages/shared` (apenas tipos/schemas públicos) |
| `apps/api` | Autenticação, endpoints REST, regras de negócio, enfileiramento, storage | `database`, `shared`, `ai`, `integrations` |
| `apps/worker` | Processamento assíncrono BullMQ, cron jobs, busca, análise, preparação, automação, e-mails | `database`, `shared`, `ai`, `integrations`, `automation` |
| `packages/database` | Modelos Prisma, migrations, client tipado e helpers de transação | `packages/shared` |
| `packages/shared` | Contratos Zod, DTOs compartilhados, enums, cálculo de hash/fingerprint | *(sem dependências internas)* |
| `packages/ai` | Prompts versionados, chamadas estruturadas ao Gemini, extração PDF/DOCX | `packages/shared` |
| `packages/integrations` | Adaptadores de fontes (ATS públicos, RSS, ingestão URL, Tier 2 metadata) | `packages/shared` |
| `packages/automation` | Fluxos Playwright (`BROWSER_ASSISTED`), contrato `JobApplicationAdapter` | `packages/shared`, `packages/integrations` |

**Regra de isolamento:** `apps/web` nunca importa `packages/database`, `packages/ai`, `packages/automation` nem lê variáveis secretas de servidor.

---

## 2. Topologia de execução (CachyOS + Docker Compose)

Para viabilizar o modo **`BROWSER_ASSISTED`** com janela visível do navegador na sessão gráfica do usuário (Wayland/X11 no CachyOS) sem gambiarra de X11 forwarding em container:

- **Docker Compose (`docker-compose.yml`):** executa exclusivamente os serviços stateful de infraestrutura:
  - `postgres` (PostgreSQL 16+)
  - `redis` (Redis 7+)
- **Host local (CachyOS):** executa diretamente via `pnpm`:
  - `apps/web` (`http://localhost:3000`)
  - `apps/api` (`http://localhost:3001`)
  - `apps/worker` (processos BullMQ + Playwright em modo headed para `BROWSER_ASSISTED`)

**Nota de runtime:** O ambiente atual dispõe de Node.js `v26.15.0` (*Current*). Na etapa de bootstrap (Prompt 02), todas as dependências nativas (Prisma, NestJS, Playwright, `mammoth`) serão validadas contra essa versão; caso ocorra incompatibilidade, será fixado `.nvmrc` em Node 22/24 LTS.

---

## 3. Arquitetura lógica

```mermaid
flowchart TD
    U["Usuário (Navegador)"] --> FE["Next.js Dashboard (apps/web)"]
    FE -->|"HTTP / Cookies HttpOnly"| API["NestJS API (apps/api)"]
    API --> DB[("PostgreSQL (Prisma)")]
    API --> ST["Storage Privado (Currículos)"]
    API --> Q["Redis / BullMQ"]

    Q --> W_SEARCH["Worker: Busca (job-search)"]
    W_SEARCH --> SRC["Adaptadores Tier 1 e Ingestão"]
    SRC --> NORM["Normalização e Deduplicação"]
    NORM --> DB

    Q --> W_AI["Worker: Análise (job-analysis)"]
    W_AI --> PRE["Pré-filtro Determinístico"]
    PRE --> GEM["Gemini API (packages/ai)"]
    GEM --> DB

    Q --> W_PREP["Worker: Preparação (application-prepare)"]
    W_PREP --> GEM
    W_PREP --> DB

    DB -->|"Revisão e Snapshot Imutável"| FE
    FE -->|"Aprovação Explícita (RN007)"| API
    API --> Q

    Q --> W_SUB["Worker: Envio (application-submit)"]
    W_SUB --> AUTO["Playwright / Adaptadores"]
    AUTO --> EXT["Plataforma de Vaga"]
    EXT -->|"Confirmação / Inconclusivo / CAPTCHA"| DB

    Q --> W_NOTIF["Worker: Notificações e Resumo 18h"]
    W_NOTIF --> RESEND["Resend (E-mail)"]
    W_NOTIF --> DB
```

---

## 4. Fluxos de comunicação e Filas (BullMQ)

### Filas configuradas no Redis

| Fila | Disparo | Concorrência | Retry / Política de falha |
| :--- | :--- | :--- | :--- |
| `job-search` | Cron a cada 2h (configurável) + busca manual | `1` por `searchConfigId` | 3 tentativas com backoff exponencial; falha isolada por fonte não aborta demais fontes |
| `job-analysis` | Imediatamente após ingestão de vaga nova + reanálise manual | `2` | 3 tentativas; erro de schema JSON do Gemini é registrado e marcado para revisão/retry |
| `application-prepare` | Vaga analisada com `score >= minScore` (75%) ou solicitação manual | `2` | 2 tentativas; respeita RN001 (não cria segunda candidatura ativa) |
| `application-submit` | Exclusivamente após transição transacional para `APPROVED` | `1` (sequencial por usuário para evitar conflito de sessão/rate limit) | **Sem retry automático em resultado inconclusivo**; apenas falhas técnicas prévias ao clique final podem ser reavaliadas |
| `notifications` | Eventos em tempo real (vaga compatível, aprovação pendente, envio, falha, `NEEDS_ACTION`) | `3` | 3 tentativas no envio de e-mail; falha no Resend gera log e mantém notificação no dashboard sem bloquear o fluxo |
| `daily-summary` | Cron diário às 18:00 (`America/Sao_Paulo`) | `1` | 2 tentativas; consolida métricas do dia |

### Garantias de concorrência e idempotência
- Jobs de busca e envio usam `jobId` determinístico no BullMQ para evitar duplicidade na fila.
- A transição `APPROVED -> PROCESSING` ocorre via `UPDATE ... WHERE status = 'APPROVED'` dentro de transação Prisma com verificação do `approvedContentHash`.
- Todo processamento gera registro em `application_logs` (quando ligado a candidatura) e logs estruturados via Pino.

---

## 5. Arquitetura de Inteligência Artificial (`packages/ai`)

### Pipeline otimizado de chamadas Gemini
1. **Pré-filtro determinístico (custo zero de tokens):** valida modalidade (ex.: rejeita estritamente presencial quando o usuário exige remoto, salvo configuração contrária), idioma e termos de exclusão configurados.
2. **`Resume Parser`:**
   - **PDF:** enviado de forma nativa/multimodal ao Gemini API para preservar estrutura de currículos com colunas e tabelas.
   - **DOCX:** texto estruturado extraído com `mammoth` e enviado ao Gemini.
   - Retorna JSON validado por Zod; campos não presentes no arquivo permanecem `null` ou `[]` (RN012).
3. **`Job Analyzer + Job Classifier` (chamada única consolidada):**
   - Recebe perfil confirmado (da versão específica do currículo) + dados normalizados da vaga.
   - Usa *Structured Outputs* (`responseSchema`) + validação Zod estrita.
   - Persiste `model`, `promptVersion`, `tokensUsed`, `resumeId` e `resumeVersion`.
4. **`Application Writer + Quality Validator` (sob demanda / score ≥ 75%):**
   - Gera carta/apresentação e respostas sugeridas com base exclusiva em fatos declarados no perfil confirmado.
   - Sinaliza automaticamente lacunas que exigem resposta humana (RN008).

### Matriz de pontuação e redistribuição proporcional

| Critério | Peso nominal | Regra quando ausente na descrição |
| :--- | :---: | :--- |
| Experiência profissional | 30% | Avaliado pelo escopo da vaga |
| Competências técnicas | 25% | Avaliado pelas tecnologias/habilidades citadas |
| Senioridade | 15% | Redistribuído proporcionalmente se não houver indicação clara |
| Formação e certificações | 10% | Redistribuído proporcionalmente se não houver exigência explícita |
| Modalidade e localização | 10% | Redistribuído proporcionalmente se não informado |
| Remuneração | 10% | Se `salaryDisclosed = false`, peso redistribuído proporcionalmente entre os critérios avaliáveis |

**Classificação:**
- `85` a `100`: `HIGH` (Alta compatibilidade)
- `75` a `84`: `INTERMEDIATE` (Compatibilidade intermediária)
- `< 75`: `LOW` (Baixa compatibilidade)
- **Bloqueio de requisito obrigatório:** se `mandatory_requirements_met === false`, gera sinalização impeditiva visível na UI mesmo que a pontuação ponderada seja alta.

### Exemplo de resposta estruturada validada

```json
{
  "score": 88,
  "classification": "HIGH",
  "salaryDisclosed": false,
  "appliedWeights": {
    "experience": 33.33,
    "skills": 27.78,
    "seniority": 16.67,
    "education": 11.11,
    "modalityLocation": 11.11,
    "compensation": 0
  },
  "strengths": [
    "Experiência em levantamento de requisitos e discovery de produto",
    "Atuação com Scrum e priorização de backlog"
  ],
  "gaps": [
    "Não foi identificada certificação CSPO no currículo"
  ],
  "missingMandatoryRequirements": [],
  "mandatory_requirements_met": true,
  "recommendation": "RECOMMEND",
  "explanation": "Forte aderência às responsabilidades de Product Owner e análise funcional; faixa salarial não divulgada na vaga."
}
```

---

## 6. Arquitetura de Automação (`packages/automation`)

### Contrato unificado
- `checkAvailability(jobUrl)`: verifica se a vaga segue ativa (RN013).
- `prepareApplication(job, profile)`: monta rascunho de respostas e metadados da plataforma.
- `submitApplication(approvedApplication)`: executa apenas após validação de pré-condições.

### Checklist obrigatório antes de qualquer envio
1. Candidatura em estado `APPROVED`.
2. `approvedSnapshot` íntegro e `approvedContentHash` igual ao hash atual do conteúdo (RN007).
3. Vaga não expirada e acessível (`checkAvailability === true`, RN013).
4. Inexistência de outra candidatura enviada/ativa para a mesma vaga ou `duplicateOfJobId` (RN001).
5. Todos os campos obrigatórios preenchidos (RN008).
6. Modo de execução autorizado (`API`, `BROWSER_ASSISTED` ou `MANUAL`) e automação global não pausada (RN015).

---

## 7. Observabilidade, Testes e Deploy

- **Logs:** Pino em formato JSON com redação automática de tokens, senhas, cookies e PII sensível.
- **Health checks:** `GET /health` na API verificando conectividade com PostgreSQL e Redis; heartbeat do worker no Redis.
- **Testes:** Vitest (unitário e integração de regras de negócio, schemas Zod, snapshot, deduplicação e mocks de Gemini/adaptadores) + Playwright Test (E2E do dashboard e formulários locais de demonstração para automação).
- **Deploy futuro:** containers separados para `web`, `api` e `worker` (quando em modo `API`/`MANUAL` headless) ou execução local controlada para `BROWSER_ASSISTED`, atrás de proxy HTTPS em produção.
