# Modelagem do Banco de Dados — Job Search Agent

**SGBD:** PostgreSQL  
**ORM:** Prisma (`packages/database`)  
**Estratégia:** Integridade referencial estrita, transações para aprovação/envio, histórico imutável de execução e exclusão lógica para auditoria.

---

## 1. Catálogo de Entidades (17 Modelos)

| # | Tabela / Modelo | Finalidade |
| :-: | :--- | :--- |
| 1 | `users` (`User`) | Credenciais e dados básicos do usuário individual |
| 2 | `professional_profiles` (`ProfessionalProfile`) | Perfil profissional consolidado, pretensão salarial e preferências |
| 3 | `resumes` (`Resume`) | Arquivos de currículo versionados, hash, texto extraído e JSON validado |
| 4 | `experiences` (`Experience`) | Experiências profissionais vinculadas ao perfil |
| 5 | `skills` (`Skill`) | Competências técnicas e comportamentais |
| 6 | `education` (`Education`) | Formação acadêmica |
| 7 | `certifications` (`Certification`) | Certificações profissionais |
| 8 | `search_configs` (`SearchConfig`) | Critérios, frequência e estado ativo/pausado das buscas |
| 9 | `job_sources` (`JobSource`) | Fontes configuradas, tipo de integração, capacidades e última sincronização |
| 10 | `jobs` (`Job`) | Oportunidades encontradas, normalizadas, deduplicadas e status de expiração |
| 11 | `job_analysis` (`JobAnalysis`) | Pontuação, classificação, justificativa e rastreabilidade do Gemini |
| 12 | `applications` (`Application`) | Candidaturas, snapshot imutável de aprovação, modo de envio e resultado |
| 13 | `application_responses` (`ApplicationResponse`) | Perguntas e respostas preparadas/revisadas por candidatura |
| 14 | `application_logs` (`ApplicationLog`) | Histórico imutável (append-only) de eventos da candidatura |
| 15 | `notification_configs` (`NotificationConfig`) | Preferências de canais, frequência e resumo diário |
| 16 | `notifications` (`Notification`) | Alertas persistidos para dashboard e controle de entrega por e-mail |
| 17 | `automation_configs` (`AutomationConfig`) | Limites diários, modo padrão e kill switch global de automação |

---

## 2. Diagrama Entidade-Relacionamento

```mermaid
erDiagram
    USER ||--|| PROFESSIONAL_PROFILE : possui
    USER ||--o{ RESUME : cadastra
    PROFESSIONAL_PROFILE ||--o{ EXPERIENCE : possui
    PROFESSIONAL_PROFILE ||--o{ SKILL : possui
    PROFESSIONAL_PROFILE ||--o{ EDUCATION : possui
    PROFESSIONAL_PROFILE ||--o{ CERTIFICATION : possui
    USER ||--o{ SEARCH_CONFIG : configura
    USER ||--o{ JOB_SOURCE : habilita
    USER ||--o{ JOB : acompanha
    JOB_SOURCE ||--o{ JOB : origina
    JOB ||--o{ JOB_ANALYSIS : recebe
    RESUME ||--o{ JOB_ANALYSIS : utilizado_em
    JOB ||--o{ APPLICATION : origina
    RESUME ||--o{ APPLICATION : anexado_em
    APPLICATION ||--o{ APPLICATION_RESPONSE : contem
    APPLICATION ||--o{ APPLICATION_LOG : registra
    USER ||--|| NOTIFICATION_CONFIG : define
    USER ||--o{ NOTIFICATION : recebe
    USER ||--|| AUTOMATION_CONFIG : configura
```

---

## 3. Especificação Detalhada dos Modelos e Constraints

### 3.1 Núcleo de Usuário e Currículo
- **`users`**: `id` (UUID), `email` (unique), `passwordHash` (Argon2id/bcrypt), `name`, `lgpdConsentAt`, `aiDataDisclosureAcceptedAt`, `createdAt`, `updatedAt`, `deletedAt`.
- **`professional_profiles`**: `id`, `userId` (unique), `headline`, `summary`, `targetRoles` (`text[]`), `seniorityLevels` (`enum[]`), `workModalities` (`enum[]`), `contractTypes` (`enum[]`), `salaryMin`, `salaryMax`, `currency` (`BRL`), `location`, `languages` (`jsonb`), `confirmedAt`, `updatedAt`.
- **`resumes`**: `id`, `userId`, `version` (int incremental por usuário), `originalFileName`, `mimeType`, `fileSizeBytes`, `fileSha256`, `storageKey` (privado), `extractedRawText`, `parsedJson` (`jsonb`), `isActive` (boolean), `confirmedAt`, `createdAt`, `deletedAt`.
  - *Constraint:* `UNIQUE (userId, version)`.
- **`experiences`**, **`skills`**, **`education`**, **`certifications`**: vinculados a `profileId` com `source` (`EXTRACTED` | `MANUAL`) e `isConfirmed`, garantindo que edições manuais não sejam sobrescritas silenciosamente por reimportações.

### 3.2 Busca e Oportunidades
- **`search_configs`**: `id`, `userId`, `name`, `roles` (`text[]`), `keywords` (`text[]`), `excludedKeywords` (`text[]`), `seniorities` (`enum[]`), `modalities` (`enum[]`), `contractTypes` (`enum[]`), `salaryMin`, `salaryMax`, `location`, `language`, `minCompatibilityScore` (default `75`), `intervalMinutes` (default `120`), `isActive` (boolean), `isPaused` (boolean), `lastRunAt`, `nextRunAt`.
- **`job_sources`**: `id`, `userId`, `provider` (`GREENHOUSE`, `LEVER`, `ASHBY`, `WORKABLE`, `RSS`, `MANUAL_URL`, `EMAIL_ALERT`, `GUPY`, `LINKEDIN`, `INDEED`, `INFOJOBS`, `GLASSDOOR`, `CAREER_SITE`), `displayName`, `tier` (`TIER_1_AUTHORIZED` | `TIER_2_ASSISTED` | `TEST_MOCK`), `integrationMethod`, `searchAvailable` (boolean), `applyMode` (`API` | `BROWSER_ASSISTED` | `MANUAL`), `requiresAuth` (boolean), `limitations`, `configJson` (`jsonb`), `isEnabled` (boolean), `lastSyncAt`, `lastSyncStatus`.
- **`jobs`**: `id`, `userId`, `sourceId`, `externalId` (nullable), `url`, `title`, `company`, `description`, `modality`, `contractType`, `seniority`, `location`, `salaryMin`, `salaryMax`, `salaryDisclosed` (boolean), `dedupFingerprint` (varchar 64), `duplicateOfJobId` (self-FK nullable), `status` (`NEW` | `ANALYZED` | `DISCARDED` | `EXPIRED`), `publishedAt`, `expiresAt`, `lastCheckedAt`, `createdAt`, `deletedAt`.
  - *Constraints:*
    - Índice único parcial: `UNIQUE (userId, sourceId, externalId) WHERE externalId IS NOT NULL`.
    - Índice único de fallback por URL normalizada: `UNIQUE (userId, url) WHERE deletedAt IS NULL`.
    - Índice em `(userId, dedupFingerprint)` para detecção rápida de duplicatas cross-source.
- **`job_analysis`**: `id`, `jobId`, `resumeId`, `resumeVersion`, `model`, `promptVersion`, `tokensUsed`, `score` (0–100), `scoreBreakdownJson` (`jsonb` com pesos aplicados), `classification` (`HIGH` | `INTERMEDIATE` | `LOW`), `strengths` (`text[]`), `gaps` (`text[]`), `missingMandatoryRequirements` (`text[]`), `mandatoryRequirementsMet` (boolean), `recommendation` (`RECOMMEND` | `REVIEW` | `SKIP`), `explanation`, `rawValidatedJson` (`jsonb`), `createdAt`.
  - *Constraint:* `UNIQUE (jobId, resumeId, promptVersion)` para evitar reprocessamento idêntico desnecessário.

### 3.3 Candidaturas, Snapshot Imutável e Auditoria
- **`applications`**:
  - `id`, `userId`, `jobId`, `resumeId`, `resumeVersion`
  - `status` (`ApplicationStatus`)
  - `outcomeStatus` (`NONE` | `INTERVIEW` | `OFFER` | `REJECTED_BY_COMPANY` | `WITHDRAWN`) — atualização manual pós-envio
  - `executionMode` (`API` | `BROWSER_ASSISTED` | `MANUAL`)
  - `coverLetter` (text), `missingFields` (`text[]`)
  - `approvedSnapshot` (`jsonb` nullable) — retrato completo (vaga, `resumeId`, `resumeVersion`, `coverLetter`, respostas)
  - `approvedContentHash` (`varchar(64)` nullable) — SHA-256 canônico do snapshot
  - `approvedAt` (`timestamp` nullable)
  - `approvalInvalidatedAt` (`timestamp` nullable)
  - `idempotencyKey` (`varchar(64)` unique)
  - `submissionConfirmationRef` (nullable)
  - `submittedAt`, `failureReason`, `createdAt`, `updatedAt`, `deletedAt`
  - *Constraint RN001 (sem candidatura duplicada ativa):* Índice único parcial `UNIQUE (userId, jobId) WHERE status NOT IN ('CANCELLED', 'REJECTED') AND deletedAt IS NULL`.
- **`application_responses`**: `id`, `applicationId`, `questionKey`, `questionLabel`, `answerText`, `isRequired` (boolean), `source` (`AI_SUGGESTED` | `USER_EDITED`), `updatedAt`.
- **`application_logs`**: `id`, `applicationId`, `eventType`, `previousStatus`, `newStatus`, `actor` (`USER` | `WORKER` | `SYSTEM`), `message`, `metadataJson` (`jsonb` sem segredos/PII), `createdAt`. *(Tabela append-only: sem `UPDATE` ou `DELETE` na aplicação).*

### 3.4 Notificações e Automação
- **`notification_configs`**: `id`, `userId` (unique), `emailEnabled` (boolean), `dashboardEnabled` (boolean), `notifyNewCompatibleJob` (boolean), `notifyPendingApproval` (boolean), `notifySubmissionResult` (boolean), `notifyNeedsAction` (boolean), `dailySummaryHour` (default `18`), `timezone` (default `America/Sao_Paulo`).
- **`notifications`**: `id`, `userId`, `type`, `title`, `body`, `entityType`, `entityId`, `readAt`, `emailStatus` (`PENDING` | `SENT` | `FAILED` | `SKIPPED`), `emailError`, `createdAt`.
- **`automation_configs`**: `id`, `userId` (unique), `automationEnabled` (boolean, default `false`), `defaultMode` (`API` | `BROWSER_ASSISTED` | `MANUAL`), `maxApplicationsPerDay` (default `5`), `isPaused` (boolean), `updatedAt`.

---

## 4. Máquina de Estados da Candidatura

```mermaid
stateDiagram-v2
    [*] --> DRAFT: Criar candidatura
    DRAFT --> PENDING_REVIEW: Validação completa
    DRAFT --> CANCELLED: Cancelar rascunho

    PENDING_REVIEW --> APPROVED: Aprovação explícita + snapshot
    PENDING_REVIEW --> REJECTED: Rejeitar oportunidade
    PENDING_REVIEW --> CANCELLED: Cancelar

    APPROVED --> PENDING_REVIEW: Edição invalida snapshot (RN007)
    APPROVED --> CANCELLED: Cancelar antes do envio
    APPROVED --> PROCESSING: Lock transacional de envio

    PROCESSING --> SUBMITTED: Confirmação confiável recebida
    PROCESSING --> NEEDS_ACTION: CAPTCHA, MFA ou resultado inconclusivo
    PROCESSING --> FAILED: Erro técnico definitivo ou vaga expirada

    NEEDS_ACTION --> PENDING_REVIEW: Usuário revisa e reaprova
    NEEDS_ACTION --> SUBMITTED: Usuário confirma envio assistido
    NEEDS_ACTION --> CANCELLED: Cancelar
```

**Regras críticas de transição:**
1. Nenhum caminho transita diretamente para `PROCESSING` ou `SUBMITTED` sem passar por `APPROVED` com `approvedContentHash` válido.
2. Qualquer alteração em `coverLetter`, `resumeId` ou `application_responses` enquanto `status === 'APPROVED'` altera atomicamente `status` para `PENDING_REVIEW` e preenche `approvalInvalidatedAt`.
3. Quando `PROCESSING` recebe resultado inconclusivo de plataforma externa, transita para `NEEDS_ACTION` (jamais reenvia automaticamente).

---

## 5. Índices e Controle de Concorrência

- Índices compostos de consulta frequente:
  - `jobs (userId, status, createdAt DESC)`
  - `job_analysis (jobId, score DESC)`
  - `applications (userId, status, updatedAt DESC)`
  - `notifications (userId, readAt, createdAt DESC)`
  - `application_logs (applicationId, createdAt ASC)`
- **Lock otimista/transacional no envio:** o worker executa `UPDATE applications SET status = 'PROCESSING' WHERE id = $1 AND status = 'APPROVED' AND approved_content_hash = $2 RETURNING *`. Se retornar `0` linhas, aborta imediatamente evitando execução concorrente.
