# Roadmap e Plano de Implementação — Job Search Agent

## 1. Visão das Fases (Estimativa Total: 6–8 semanas)

| Fase | Entrega | Prompts | Estimativa |
| :---: | :--- | :---: | :---: |
| **1** | Fundação, arquitetura, banco, autenticação e currículo | 01, 02, 03, 04 | 1 semana |
| **2** | Configuração de buscas, motor e adaptadores autorizados | 05, 06 | 1–2 semanas |
| **3** | Integração Google Gemini e pontuação de compatibilidade | 07 | 1 semana |
| **4** | Preparação, revisão e aprovação com snapshot imutável | 08 | 1–2 semanas |
| **5** | Execução assistida/autorizada, notificações e dashboard | 09, 10, 11 | 1 semana |
| **6** | Auditoria de homologação, segurança e deploy | 12, 13 | 1 semana |

---

## 2. Marcos de Entrega

1. **Marco 1 — Fundação funcional:** monorepositório pnpm, PostgreSQL + Redis no Docker Compose, autenticação segura, upload e extração/confirmação de currículo versionado.
2. **Marco 2 — Busca real funcional:** pelo menos uma fonte real autorizada (ATS público / feed / ingestão por URL) localizando, normalizando e deduplicando vagas.
3. **Marco 3 — Inteligência funcional:** pipeline Gemini validado com currículos e vagas reais, aplicando pesos, redistribuição proporcional e impedimento de requisitos obrigatórios.
4. **Marco 4 — Candidatura semiautomática:** preparação de respostas, revisão na UI e aprovação explícita com snapshot imutável (invalidação automática ao editar).
5. **Marco 5 — Execução e notificações:** fluxo `BROWSER_ASSISTED`/`MANUAL` (e `API` onde autorizado) homologado em ambiente real/local de testes + alertas no dashboard e e-mail (Resend) sem bloqueio.
6. **Marco 6 — MVP homologado:** todos os 13 cenários obrigatórios testados, auditoria de segurança concluída e plano de deploy aprovado.

---

## 3. Critérios de Passagem entre Etapas

Seguindo o `GEMINI.md`, **não avançar para a próxima etapa enquanto houver erros críticos**:
- Tipagem TypeScript estrita sem erros (`pnpm build`).
- Testes unitários e de integração da etapa passando (`pnpm test`).
- Validações Zod e regras de negócio críticas (RN001–RN015) cobertas.
- Documentação atualizada sempre que houver alteração de contrato ou modelo.

---

## 4. Prioridades Técnicas Permanentes

1. Garantir qualidade e aderência na seleção das vagas.
2. Preservar a integridade das informações profissionais (zero invenção pela IA).
3. Evitar duplicidade de vagas e candidaturas ativas.
4. Exigir aprovação humana explícita vinculada ao conteúdo exato revisado.
5. Registrar resultados reais sem falsas confirmações.
6. Manter a operação em produção independente do Antigravity aberto.

---

## 5. Checklist de Implementação

- [x] Criar diretório `job-search-agent` e inicializar Git.
- [x] Criar `GEMINI.md` com o Prompt Mestre e decisões arquiteturais v1.0.
- [x] Executar **Prompt 01** (documentação arquitetural em `docs/`) — aprovado.
- [x] Executar **Prompt 02** (bootstrap monorepo pnpm + Docker Compose PostgreSQL/Redis + validação no Node `v26.15.0`).
- [x] Executar **Prompt 03** (schema Prisma dos 17 modelos, migrations, seed e autenticação).
- [x] Executar **Prompt 04** (upload PDF/DOCX, storage privado, parser Gemini e versionamento).
- [x] Executar **Prompt 05** (configuração de buscas e perfil inicial).
- [x] Executar **Prompt 06** (motor de busca, adaptadores Tier 1/Tier 2 e deduplicação).
- [x] Executar **Prompt 07** (pipeline Gemini de análise, classificação e validação).
- [x] Executar **Prompt 08** (preparação, revisão e aprovação com snapshot imutável).
- [x] Homologar fluxo de aprovação.
- [x] Executar **Prompt 09** (motor Playwright `BROWSER_ASSISTED`/`MANUAL` e formulários de demonstração).
- [x] Executar **Prompt 10** (notificações dashboard + Resend + agendamentos BullMQ).
- [x] Executar **Prompt 11** (dashboard completo Next.js + shadcn/ui).
- [x] Executar **Prompt 12** (auditoria completa e relatórios de homologação/segurança/testes).
- [x] Executar **Prompt 13** (preparação para produção após aprovação).
