# Segurança e LGPD — Job Search Agent

## 1. Modelo de Ameaças e Princípios

- Aplicação **single-user** executada em ambiente privado/controlado, mas desenhada com rigor de produção: **nenhum segredo no frontend**, isolamento estrito por `userId`, validação em todas as entradas com Zod e auditoria imutável de decisões críticas.
- O envio de candidaturas exige **autorização humana vinculada a hash criptográfico** (`approvedContentHash`), impedindo que alterações posteriores ou falhas de concorrência enviem conteúdo não revisado.

---

## 2. Autenticação, Sessão e Controle de Acesso

- **Hash de senha:** Argon2id (preferencial) ou bcrypt com salt automático e custo adequado.
- **Sessão:** JWT assinado com `JWT_SECRET` armazenado exclusivamente no backend, entregue via cookie `HttpOnly`, `SameSite=Lax` e `Secure` em produção (HTTPS).
- **Rate limiting:** limitação de tentativas em `/auth/login` e endpoints sensíveis para mitigar força bruta.
- **Isolamento de dados:** todas as queries Prisma filtram explicitamente por `userId` extraído da sessão autenticada.
- **Recuperação de acesso no MVP:** por se tratar de aplicação de uso individual, o reset de senha é executado via comando CLI local administrativo (sem superfície extra de tokens por e-mail no MVP).

---

## 3. Storage Privado e Proteção de Arquivos

- **Upload de currículos (PDF e DOCX):**
  - Validação de extensão, cabeçalho MIME e **magic bytes** reais do arquivo (`%PDF-` para PDF; assinatura PKZIP + estrutura OOXML para DOCX).
  - Limite rígido de tamanho (ex.: 10 MB).
  - Armazenamento fora da árvore pública (`./storage/private` no modo local ou bucket privado em produção), com nomes baseados em UUID e hash SHA-256.
- **Download protegido:** servido exclusivamente via endpoint autenticado da API com verificação de posse (`userId`) ou URL assinada com expiração curta.

---

## 4. Segredos, Logs e Transporte

- **Segredos:** `GEMINI_API_KEY`, `RESEND_API_KEY`, `JWT_SECRET`, `AUTH_SECRET` e `DATABASE_URL` residem apenas em `.env` local (ignorado pelo Git) e variáveis de ambiente do servidor. Nunca prefixados com `NEXT_PUBLIC_`.
- **HTTPS:** obrigatório em produção via proxy reverso (Caddy/Nginx/Cloudflare).
- **Logs seguros (Pino redaction):** configuração de `redact` removendo obrigatoriamente:
  - `req.headers.authorization`, `req.headers.cookie`, `set-cookie`
  - `password`, `passwordHash`, `token`, `refreshToken`, `apiKey`, `secret`
  - Conteúdo integral de currículos (`extractedRawText`), CPF, RG e endereço residencial completo.

---

## 5. Conformidade LGPD e Uso de IA (Gemini)

1. **Consentimento e transparência:** no onboarding/cadastro, registrar timestamp de ciência (`lgpdConsentAt` e `aiDataDisclosureAcceptedAt`) informando explicitamente que trechos do currículo e descrições de vagas serão processados pela Google Gemini API.
2. **Retenção e treinamento no provedor de IA:** utilizar a Gemini API em **tier pago** (onde prompts e respostas não são utilizados para treinamento de modelos pela Google conforme termos da API) e revisar periodicamente a política de retenção configurada no projeto Google Cloud.
3. **Minimização de dados (Data Minimization):** oferecer sanitização/mascaramento opcional de identificadores desnecessários para análise de vaga (CPF, RG, data de nascimento, endereço residencial completo) antes de enviar o texto do currículo ao Gemini.
4. **Direitos do titular:**
   - **Exportação:** endpoint para exportar perfil, currículos, análises e histórico de candidaturas em JSON.
   - **Exclusão:** endpoint para exclusão de conta e expurgo de arquivos do storage privado (mantendo apenas o mínimo exigido ou removendo integralmente conforme escolha do usuário).
5. **Auditoria de autorizações:** registro imutável em `application_logs` e `approvedSnapshot` comprovando o que foi aprovado e quando foi enviado.
6. **Backups:** rotina documentada de `pg_dump` criptografado/protegido em ambiente privado.

---

## 6. Controles de Segurança na Automação

- **Proibição de bypass:** nunca contornar CAPTCHA, Cloudflare/bot checks, autenticação multifator (MFA) ou paywalls. Ao detectar qualquer barreira (RN011), interromper imediatamente a execução, marcar `NEEDS_ACTION` e notificar o usuário.
- **Sem credenciais de terceiros em texto claro:** no modo `BROWSER_ASSISTED`, o usuário autentica diretamente na janela do navegador assistido quando necessário, sem exigir que a API armazene senhas de LinkedIn/Gupy/Indeed em banco de dados.
- **Limites de segurança:** `MAX_APPLICATIONS_PER_DAY` (padrão `5`), flag `AUTOMATION_ENABLED=false` por padrão e kill switch imediato (`isPaused`, RN015).
