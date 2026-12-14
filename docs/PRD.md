# PRD — Job Search Agent (MVP v1.0)

**Versão:** 1.0  
**Data:** 14/12/2026  
**Uso:** Individual (single-user)  
**Modo de operação:** Semiautomático (Human-in-the-Loop obrigatório)

---

## 1. Visão geral e objetivos

O **Job Search Agent** é uma aplicação web de uso individual projetada para automatizar a descoberta, triagem, análise de compatibilidade e preparação de candidaturas a vagas de emprego, mantendo o usuário no controle final antes de qualquer envio.

### Objetivos do produto
- Centralizar o currículo e os dados profissionais estruturados com controle de versões.
- Automatizar a busca periódica de vagas em fontes autorizadas e feeds configurados.
- Identificar vagas duplicadas (inclusive entre fontes distintas) e oportunidades expiradas.
- Avaliar objetivamente a compatibilidade de cada vaga com o perfil usando Google Gemini.
- Preparar respostas e apresentação para candidaturas compatíveis sem inventar experiências ou credenciais.
- Exigir aprovação explícita vinculada ao conteúdo exato revisado antes de qualquer envio.
- Executar o envio via integração oficialmente autorizada (`API`) ou fluxo assistido/manual (`BROWSER_ASSISTED` / `MANUAL`).
- Registrar histórico imutável de execuções e notificar o usuário no dashboard e por e-mail.

---

## 2. Escopo do MVP

### Incluído no MVP
- Upload de currículo em PDF e DOCX com armazenamento em storage privado.
- Extração e estruturação de perfil com Google Gemini (leitura nativa multimodal para PDF e extração via `mammoth` para DOCX).
- Edição e confirmação manual dos dados extraídos, mantendo histórico de versões do currículo.
- Configuração de cargos, senioridade, modalidade, contratação, localidade, idioma, faixa salarial e compatibilidade mínima.
- Busca de vagas em fontes autorizadas (boards públicos de ATS como Greenhouse, Lever, Ashby, Workable; feeds RSS/Atom; repositórios públicos BR) e ingestão assistida (colagem de URL manual e alertas de e-mail encaminhados).
- Deduplicação por origem/ID externo e por fingerprint normalizado cross-source, além de armazenamento estruturado.
- Análise de compatibilidade com pontuação ponderada, redistribuição proporcional de critérios não informados (ex.: salário omitido) e sinalização de requisitos obrigatórios não atendidos.
- Preparação, revisão e aprovação explícita de candidaturas com snapshot imutável.
- Envio por integração autorizada (`API`), navegador assistido (`BROWSER_ASSISTED`) ou abertura manual (`MANUAL`).
- Notificações no dashboard e por e-mail (Resend), incluindo resumo diário às 18h (`America/Sao_Paulo`).
- Histórico, logs estruturados e atualização **manual** de status pós-envio (`INTERVIEW`, `OFFER`, `REJECTED_BY_COMPANY`, `WITHDRAWN`) para alimentar os indicadores do dashboard.

### Fora do MVP
- Aplicativos nativos Android e iOS.
- Uso multiusuário, tenants ou planos comerciais.
- Pagamentos, cobranças e assinaturas.
- Integração com WhatsApp.
- Monitoramento automático ou avançado de agenda/entrevistas.
- Previsão probabilística de contratação.
- Envio autônomo de candidaturas sem aprovação humana explícita.
- Scraping proibido ou contorno de CAPTCHA, MFA e proteções de plataformas.

---

## 3. Perfil inicial de busca

Os parâmetros abaixo são carregados como padrão editável pelo usuário na aplicação:

| Configuração | Valor inicial |
| :--- | :--- |
| Objetivo | Recolocação profissional |
| Cargos | Product Owner, Business Analyst, Analista de Requisitos, Analista de Sistemas |
| Senioridade | Júnior e Pleno |
| Modalidade | Remoto |
| Contratação | CLT e PJ |
| Pretensão salarial | R$ 6.353 a R$ 8.453 |
| Localidade | Brasil |
| Idioma | Português |
| Compatibilidade mínima | 75% |
| Automação | Semiautomática |
| Aprovação | Obrigatória antes do envio |

**Restrição absoluta:** a IA não pode modificar automaticamente a pretensão salarial, a senioridade ou as experiências declaradas no currículo.

---

## 4. Jornadas principais do usuário

### Jornada 1 — Onboarding de currículo e perfil
1. Usuário cria conta local única (ou faz login) e registra consentimento explícito para processamento de currículo e envio controlado de dados ao Gemini.
2. Faz upload de currículo em PDF ou DOCX.
3. O sistema valida formato/tamanho, salva em storage privado, extrai informações via Gemini sem inventar dados ausentes e exibe os campos estruturados.
4. O usuário revisa, edita e confirma o perfil. Versões anteriores do currículo permanecem preservadas.

### Jornada 2 — Configuração de busca e fontes
1. Usuário ajusta cargos, palavras-chave, senioridade, modalidade, regime de contratação, faixa salarial, localidade, idioma, compatibilidade mínima (padrão 75%) e frequência (padrão 2 horas).
2. Habilita fontes autorizadas (Tier 1 com busca automática e/ou fontes Tier 2 com ingestão por link/alerta).
3. Pode pausar/retomar buscas ou disparar uma busca manual a qualquer momento.

### Jornada 3 — Descoberta, triagem e análise IA
1. O worker executa a busca programada ou manual, normaliza e deduplica as vagas encontradas.
2. Um pré-filtro determinístico descarta vagas incompatíveis com filtros rígidos antes de consumir tokens do Gemini.
3. O Gemini analisa cada vaga elegível em relação à versão ativa do currículo, gerando pontuação (0–100), classificação, pontos fortes, lacunas e justificativa.
4. Vagas com score ≥ 75% disparam notificação imediata e entram na fila de preparação de candidatura.

### Jornada 4 — Preparação, revisão e aprovação (HITL)
1. O sistema gera o rascunho (`DRAFT`) da candidatura com apresentação e respostas sugeridas sem inventar qualificações, valida completude e move para `PENDING_REVIEW` (ou sinaliza campos pendentes para complemento manual).
2. Na tela de aprovação, o usuário visualiza empresa, cargo, descrição resumida, compatibilidade, pontos fortes/atenção, currículo vinculado, respostas preparadas, link original e plataforma.
3. Usuário pode **Aprovar**, **Editar respostas**, **Substituir currículo**, **Rejeitar** ou **Abrir página original**.
4. A aprovação gera um **snapshot imutável** e hash SHA-256; qualquer edição posterior invalida automaticamente a aprovação anterior.

### Jornada 5 — Execução controlada e acompanhamento
1. Ao processar uma candidatura `APPROVED`, o worker valida todas as pré-condições (snapshot íntegro, vaga disponível, não duplicada, campos completos).
2. Executa no modo suportado pelo adaptador: `API` (autorizada), `BROWSER_ASSISTED` (abre o navegador no host para preenchimento assistido e eventual CAPTCHA/MFA humano) ou `MANUAL`.
3. Registra `SUBMITTED` somente com confirmação confiável; resultados inconclusivos são registrados sem reenvio automático.
4. O usuário acompanha status, logs e pode registrar manualmente retornos da empresa (`INTERVIEW`, `OFFER`, `REJECTED_BY_COMPANY`).

---

## 5. Interface e indicadores do Dashboard

### Navegação principal
- Dashboard
- Meu currículo e Perfil
- Buscar vagas / Configuração de buscas
- Análises IA
- Candidaturas (Preparação → Aprovação → Envio → Acompanhamento)
- Notificações
- Configurações e Histórico de automações

### Indicadores do Dashboard
- Total de vagas encontradas
- Vagas compatíveis (≥ corte configurado)
- Candidaturas pendentes de aprovação
- Candidaturas enviadas
- Candidaturas com falha / ação necessária
- Entrevistas identificadas (via marcação manual pós-envio no MVP)
- Taxa média de compatibilidade
- Atividades recentes

---

## 6. Critérios de aceite do MVP

1. O usuário consegue importar currículo PDF ou DOCX válido e tem uploads inválidos rejeitados.
2. O sistema interpreta e estrutura o perfil com Gemini sem inventar dados ausentes, permitindo edição e confirmação manual.
3. O usuário configura cargos, senioridade, salários, modalidades, fontes e frequência de busca.
4. O sistema localiza vagas reais em fontes autorizadas configuradas (Tier 1 e/ou ingestão por link/alerta).
5. O sistema identifica oportunidades duplicadas (mesma fonte e cross-source) e vagas expiradas.
6. O Gemini analisa compatibilidade com schema validado e armazena modelo, versão do currículo e resultado.
7. O usuário visualiza vagas recomendadas, pontuação, lacunas e justificativa.
8. O sistema prepara candidaturas com respostas e valida pendências obrigatórias.
9. O usuário revisa e aprova explicitamente, com snapshot imutável invalidado em caso de edição.
10. O sistema executa o envio por pelo menos um fluxo autorizado ou fluxo assistido (`BROWSER_ASSISTED`/`MANUAL`) funcional em ambiente real.
11. O resultado real (sucesso confirmado, falha, intervenção ou inconclusivo) é registrado em log imutável.
12. O usuário recebe notificações no dashboard e por e-mail sem bloquear o fluxo principal em caso de falha de e-mail.
13. O histórico completo e os indicadores ficam disponíveis no dashboard com dados reais da API.
14. Não existe nenhum caminho técnico de envio sem aprovação humana prévia vinculada ao snapshot revisado.
