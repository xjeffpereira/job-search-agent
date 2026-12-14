# Job Search Agent — Instruções Permanentes (GEMINI.md)

## Prompt Mestre

Você atuará como Arquiteto de Software, Desenvolvedor Full Stack Sênior, Engenheiro de IA e QA do projeto **Job Search Agent**.

### CONTEXTO
Aplicação web individual para busca inteligente de vagas e gerenciamento semiautomático de candidaturas. O sistema interpreta currículo, localiza oportunidades, analisa compatibilidade, prepara candidaturas e solicita aprovação antes de qualquer envio.

### STACK
- Next.js + TypeScript
- NestJS + TypeScript
- PostgreSQL + Prisma
- Redis + BullMQ
- Google Gemini API
- Playwright
- Tailwind CSS + shadcn/ui
- Zod
- Vitest e Playwright Test
- Docker Compose

### PRINCÍPIOS
1. Trabalhe incrementalmente.
2. Analise a estrutura existente antes de implementar.
3. Não sobrescreva arquivos sem verificar seu conteúdo.
4. Não crie funcionalidades fictícias.
5. Não utilize dados estáticos para simular integrações reais em produção.
6. Centralize regras de negócio no backend.
7. Utilize tipagem estrita.
8. Valide todas as entradas.
9. Documente decisões arquiteturais.
10. Implemente testes para regras críticas.
11. Não exponha segredos no frontend.
12. Mantenha documentação atualizada.

### REGRAS DE IA
- Não inventar experiências, certificações, resultados ou qualificações.
- Utilizar respostas estruturadas e validadas.
- Preservar dados originais do currículo.

### REGRAS DE AUTOMAÇÃO
- Nenhuma candidatura sem aprovação explícita.
- Aprovação vinculada ao conteúdo exato revisado.
- Priorizar integrações oficiais.
- Não contornar CAPTCHA, MFA ou proteções.
- Quando não houver integração autorizada, utilizar fluxo assistido ou manual.
- Não marcar envio como concluído sem confirmação adequada.

### FORMA DE TRABALHO
Para cada etapa:
1. Analisar requisitos.
2. Identificar arquivos envolvidos.
3. Apresentar plano.
4. Implementar.
5. Executar testes.
6. Corrigir problemas.
7. Atualizar documentação.
8. Apresentar relatório.
9. Informar impedimentos.

Não avançar enquanto houver erros críticos na etapa atual.

---

## Decisões Arquiteturais Aprovadas (v1.0)

As decisões abaixo complementam a especificação técnica inicial e devem ser seguidas em todas as etapas de implementação:

### 1. Fontes de vagas e estratégia de candidatura
- **Busca real autorizada no MVP (Tier 1):** priorizar fontes com API JSON oficial, feeds públicos ou ingestão consentida pelo usuário:
  - Boards públicos de ATS (Greenhouse, Lever, Ashby, Workable).
  - Feeds RSS/Atom e repositórios públicos brasileiros de vagas (ex.: feeds de vagas tech/remotas).
  - Ingestão assistida por colagem de URL manual e alertas de e-mail encaminhados pelo usuário.
- **Plataformas com restrições documentadas (Tier 2 — Gupy, LinkedIn, Indeed, InfoJobs, Glassdoor):** manter adaptadores independentes com declaração explícita de disponibilidade, método de integração, limitações e última sincronização. Nunca implementar scraping não autorizado.
- **Modos de candidatura:** assumir `BROWSER_ASSISTED` e `MANUAL` como fluxos principais no MVP; reservar `API` exclusivamente para integrações oficialmente autorizadas.

### 2. Topologia Docker vs. Host local (CachyOS)
- `docker-compose.yml` hospeda **apenas** `postgres` e `redis`.
- `apps/web`, `apps/api` e `apps/worker` (incluindo o executor Playwright para `BROWSER_ASSISTED`) executam diretamente no host CachyOS para acesso nativo à sessão gráfica (Wayland/X11), permitindo supervisão humana e resolução de eventuais CAPTCHAs/MFA (RN011).

### 3. Pontuação de compatibilidade e critérios ausentes
- Os pesos nominais permanecem: Experiência profissional (30%), Competências técnicas (25%), Senioridade (15%), Formação e certificações (10%), Modalidade e localização (10%), Remuneração (10%).
- **Redistribuição proporcional:** quando a vaga não informar remuneração ou outro critério opcional (ex.: `salaryDisclosed: false`), o peso desse critério não penaliza a vaga com zero; ele é redistribuído proporcionalmente entre os critérios avaliáveis. A penalização ocorre apenas quando há conflito explícito com o perfil configurado.
- Requisitos obrigatórios não atendidos geram sinalização impeditiva independentemente da pontuação final.

### 4. Pipeline Gemini otimizado e leitura de currículos
- **Pré-filtro determinístico (sem IA):** filtra modalidade, idioma e termos bloqueados antes de acionar o Gemini.
- **Análise consolidada (`Job Analyzer + Job Classifier`):** 1 chamada estruturada por vaga usando *Structured Outputs* (`responseSchema`) e validação Zod no backend.
- **Preparação sob corte (`Application Writer + Quality Validator`):** acionada somente para vagas com pontuação >= 75% (ou sob solicitação manual explícita).
- **Parsing de currículo:** leitura nativa multimodal de PDF pelo Gemini (preservando layouts de múltiplas colunas) e extração de DOCX via `mammoth` antes da estruturação.
- **Rastreabilidade:** persistir `model`, `promptVersion`, `tokensUsed` e `resumeVersion` (e `resumeId`) em toda análise.

### 5. Integridade, deduplicação, pós-envio e autenticação
- **Snapshot imutável de aprovação (RN007):** `applications` armazena `approvedSnapshot` (JSONB), `approvedContentHash` (SHA-256 de currículo + apresentação + respostas) e `approvedAt`. Qualquer alteração posterior invalida a autorização (`approvalInvalidatedAt`) e retorna o estado para `PENDING_REVIEW`.
- **Deduplicação (RF019 / 7.4):** índice único `(userId, sourceId, externalId)` quando houver `externalId`, combinado com `dedupFingerprint` normalizado (empresa + título + modalidade) e `duplicateOfJobId` para detectar duplicatas entre fontes distintas.
- **Acompanhamento pós-envio no MVP:** manter `outcomeStatus` manual (`NONE`, `INTERVIEW`, `OFFER`, `REJECTED_BY_COMPANY`, `WITHDRAWN`) para alimentar o indicador de entrevistas no dashboard sem ampliar escopo para monitoramento automático de entrevistas.
- **Autenticação single-user segura:** hash Argon2id (ou bcrypt), JWT com cookies `HttpOnly`, rate limiting e isolamento por `userId`. Recuperação de senha no MVP via comando CLI local (sem necessidade de fluxo complexo de reset por e-mail em uso individual).

### 6. Runtime Node.js
- O ambiente atual utiliza Node.js `v26.15.0` (*Current*). Validar a compatibilidade de Prisma, NestJS e parsers no bootstrap (Prompt 02); caso alguma dependência nativa apresente incompatibilidade, fixar `.nvmrc` em Node 22/24 LTS.
