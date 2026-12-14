# Relatório de Segurança — Job Search Agent

**Data:** 2026-12-14  

## 1. Varredura de Segredos e Dados Pessoais

- **Segredos hardcoded no código:** `0` encontrados (`grep` por padrões `AIza...`, `re_...`, `BEGIN PRIVATE KEY` em `apps/` e `packages/` retornou `NO_SECRETS_FOUND`).
- **Redação em logs (Pino):** `apps/api/src/main.ts` e `apps/worker/src/main.ts` redigem `password`, `passwordHash`, `token`, `apiKey`, `secret`, `extractedRawText`, `authorization`, `cookie`.
- **Autenticação & Sessão:** Senhas com `scrypt` + salt aleatório; JWT armazenado apenas em cookie `HttpOnly`, `SameSite=Lax`, nunca exposto no JSON de login/registro; revogação imediata via `tokenVersion` no PostgreSQL.
- **Storage Privado:** Arquivos de currículo salvos fora de `public/`, validados por magic bytes (`PDF`/`DOCX`) e limite de descompressão ZIP, servidos via token HMAC assinado com `Cache-Control: private, no-store`.
- **Rate Limiting:** Redis atômico via Lua script (`RateLimitGuard`) protegendo endpoints críticos de autenticação e disparo de buscas.
- **Proteção contra acesso cruzado:** Todas as consultas de negócio (`resumes`, `search`, `jobs`, `analysis`, `applications`, `notifications`, `automation`) filtram explicitamente por `userId` autenticado.

## 2. Auditoria de Dependências (`pnpm audit --prod`)

Executado em `2026-12-14` (após correções do `/code-review`):
- **Vulnerabilidades corrigidas nesta auditoria:** `adm-zip` atualizado para `0.6.1`, `postcss` (`>=8.5.23`) e `uuid` (`>=11.1.1`) via `pnpm-workspace.yaml` (`overrides`), além de proteção SSRF em `checkUrlAvailability` e headers HTTP de segurança em `apps/api/src/main.ts`.
- **Total restante (`pnpm audit --prod`):** `1` vulnerabilidade (`1 high`, `0 critical`).
- **Item restante:**
  - `zod < 4.6.6` (GHSA-mrhx-c7xc-m3w5) — mitigado no projeto por limites explícitos `.max(...)` em arrays/strings nos schemas Zod da API; migração futura planejada para `zod >= 4.6.6` (major upgrade).

## 3. Ações Recomendadas Pré-Deploy

1. Avaliar migração controlada de `zod` v3 para `>= 4.6.6` em ciclo pós-MVP.
2. Configurar `JWT_SECRET` e `AUTH_SECRET` criptograficamente aleatórios (mín. 32 bytes) apenas no cofre/ambiente de produção.
3. Ativar HTTPS/TLS reverso (Nginx/Caddy/Cloudflare) com `NODE_ENV=production` para cookie `Secure`.
