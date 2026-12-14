# Changelog

Todas as mudanças notáveis neste projeto são documentadas neste arquivo seguindo o formato [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/) e [Versionamento Semântico](https://semver.org/lang/pt-BR/).

## [1.0.0] - 2026-12-14

### Adicionado
- **Autenticação e isolamento multiusuário:** registro, login via cookie `HttpOnly`, recuperação de senha, alteração de senha com revogação de sessão e rate-limit via Redis (`apps/api`).
- **Currículos e Perfil Profissional:** upload de PDF/DOCX em armazenamento privado com tokens HMAC, extração estruturada com Google Gemini (`gemini-3.5-flash-lite`), reprocessamento e confirmação explícita do perfil com proteção `RN012`.
- **Busca e Fontes de Vagas (`CAREER_SITE`):** adaptadores oficiais para boards públicos do Greenhouse, Lever e feeds RSS/Atom configuráveis por usuário, com agendamento periódico no Worker.
- **Ingestão automática de alertas de e-mail:** parser multi-portal (`LinkedIn`, `Indeed`/`br.indeed.com`, `Gupy`, `InfoJobs`, `Glassdoor`), scheduler IMAP no Worker (`imapflow`/`mailparser`), webhook protegido (`POST /webhooks/email-alerts`) e importação direta pelo dashboard (`POST /jobs/ingest-email`).
- **Análise de compatibilidade com IA:** avaliação aderente ao perfil confirmado com validação Zod, persistência da versão do currículo e controle de taxa na fila `job-analysis` (`10` req/`60s`, `concurrency: 1`, `3` tentativas com backoff exponencial de `15s`).
- **Candidaturas e Aprovação Humana:** geração de rascunho/carta de apresentação, verificação de campos obrigatórios (`RN008`), snapshot imutável com hash `SHA-256` (`RN007`), proteção contra dupla aprovação concorrente e invalidação automática ao editar (`RN007`).
- **Engine de Automação Playwright:** modos `BROWSER_ASSISTED`, `API` e `MANUAL`, detecção de CAPTCHA/MFA com pausa segura em `NEEDS_ACTION` (`RN011`) e bloqueio contra SSRF em URLs internas.
- **Notificações e Resumo Diário:** centro de notificações no painel, envio opcional via Resend e resumo diário às 18:00 (`America/Sao_Paulo`).
- **Dashboard Web (Next.js 15):** telas completas para visão geral, currículo, fontes/busca, vagas, análises, candidaturas, notificações e configurações.
- **Prontidão de Produção e Segurança:** Dockerfiles alinhados a `pnpm@12.28.0` executando como usuário não-root `node`, `docker-compose.prod.yml`, scripts de backup/restore PostgreSQL, headers HTTP de segurança e suíte completa de relatórios (`PRODUCTION_READINESS.md`, `RELATORIO_HOMOLOGACAO.md`, `RELATORIO_SEGURANCA.md`, `TEST_REPORT.md`).
