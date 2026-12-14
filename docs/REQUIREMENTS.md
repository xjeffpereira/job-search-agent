# Requisitos e Regras de Negócio — Job Search Agent

## 1. Requisitos Funcionais

### RF01 — Gestão de currículo
| ID | Requisito | Prioridade | Notas de implementação |
| :--- | :--- | :---: | :--- |
| RF001 | Permitir upload de PDF e DOCX | Alta | Validação de MIME, extensão, magic bytes e tamanho máximo |
| RF002 | Extrair informações utilizando Gemini | Alta | PDF multimodal nativo no Gemini; DOCX via `mammoth` + Gemini |
| RF003 | Identificar experiências profissionais | Alta | Campos ausentes retornam `null` (nunca inventados) |
| RF004 | Identificar competências técnicas e comportamentais | Alta | Lista estruturada e editável |
| RF005 | Identificar formação acadêmica e certificações | Média | Persistidos em `education` e `certifications` |
| RF006 | Permitir edição manual do perfil extraído | Alta | Exige confirmação explícita do usuário |
| RF007 | Permitir substituir o currículo | Alta | Cria nova versão ativa preservando histórico |
| RF008 | Manter versões anteriores do currículo | Média | Versionamento incremental vinculado às análises |

### RF02 — Configuração de buscas
| ID | Requisito | Prioridade | Notas de implementação |
| :--- | :--- | :---: | :--- |
| RF009 | Cadastrar cargos desejados | Alta | Lista editável com valor inicial da spec |
| RF010 | Configurar senioridade | Alta | Júnior, Pleno, etc. (imutável pela IA) |
| RF011 | Configurar modalidade de trabalho | Alta | Remoto, Híbrido, Presencial |
| RF012 | Definir pretensão salarial | Alta | Faixa mínima/máxima (imutável pela IA) |
| RF013 | Definir regime de contratação | Alta | CLT, PJ, etc. |
| RF014 | Configurar fontes de pesquisa | Alta | Adaptadores Tier 1 e Tier 2 com flags explícitas |
| RF015 | Definir frequência de execução | Alta | Padrão 120 minutos (2 horas) |
| RF016 | Permitir ativar e pausar buscas | Alta | Controle imediato por configuração e global |

### RF03 — Busca e processamento de vagas
| ID | Requisito | Prioridade | Notas de implementação |
| :--- | :--- | :---: | :--- |
| RF017 | Executar buscas programadas | Alta | Agendador BullMQ |
| RF018 | Consultar as fontes habilitadas | Alta | Execução isolada por adaptador autorizado |
| RF019 | Identificar vagas duplicadas | Alta | Chave `(userId, sourceId, externalId)` + `dedupFingerprint` cross-source |
| RF020 | Armazenar informações das oportunidades | Alta | Normalização de campos e status |
| RF021 | Registrar origem e link da vaga | Alta | Obrigatório pela RN002 |
| RF022 | Identificar vagas expiradas | Média | Verificação na busca e pré-envio (`checkAvailability`) |
| RF023 | Permitir busca manual | Alta | Disparo sob demanda + ingestão manual por URL |

### RF04 — Inteligência artificial
| ID | Requisito | Prioridade | Notas de implementação |
| :--- | :--- | :---: | :--- |
| RF024 | Analisar compatibilidade entre currículo e vaga | Alta | Pré-filtro determinístico seguido de chamada estruturada Gemini |
| RF025 | Gerar pontuação de compatibilidade | Alta | Escala 0–100 com redistribuição proporcional quando critério opcional ausente |
| RF026 | Identificar requisitos obrigatórios não atendidos | Alta | Sinalização impeditiva explícita |
| RF027 | Identificar requisitos desejáveis atendidos | Alta | Listados em `strengths` |
| RF028 | Classificar oportunidades | Alta | `HIGH` (85–100), `INTERMEDIATE` (75–84), `LOW` (< 75) |
| RF029 | Gerar justificativa da classificação | Alta | Texto claro validado por schema Zod |
| RF030 | Preparar respostas para formulários | Alta | Acionado para score ≥ 75% ou sob demanda manual |

### RF05 — Candidaturas
| ID | Requisito | Prioridade | Notas de implementação |
| :--- | :--- | :---: | :--- |
| RF031 | Criar candidatura a partir de uma vaga | Alta | Bloqueado se já houver candidatura ativa (RN001) |
| RF032 | Preparar informações e respostas | Alta | Identifica campos faltantes antes da revisão |
| RF033 | Permitir revisão antes do envio | Alta | Tela dedicada com todos os dados e currículo selecionado |
| RF034 | Solicitar aprovação do usuário | Alta | Gera `approvedSnapshot` + hash SHA-256 |
| RF035 | Executar candidatura por integração autorizada | Alta | Modos `API`, `BROWSER_ASSISTED` e `MANUAL` |
| RF036 | Registrar sucesso ou falha | Alta | Log imutável + confirmação confiável obrigatória |
| RF037 | Impedir envio duplicado | Alta | Lock transacional + `idempotencyKey` + constraint parcial |
| RF038 | Permitir cancelar candidatura pendente | Alta | Permitido em `DRAFT`, `PENDING_REVIEW`, `APPROVED` e `NEEDS_ACTION` |

### RF06 — Notificações e acompanhamento
| ID | Requisito | Prioridade | Notas de implementação |
| :--- | :--- | :---: | :--- |
| RF039 | Notificar novas vagas compatíveis | Alta | Imediato ao atingir score mínimo |
| RF040 | Notificar candidaturas aguardando aprovação | Alta | Ao entrar em `PENDING_REVIEW` |
| RF041 | Notificar envio concluído | Alta | Apenas após confirmação registrada |
| RF042 | Notificar falhas | Alta | Falhas técnicas, expiração ou `NEEDS_ACTION` |
| RF043 | Exibir notificações no dashboard | Alta | Central de notificações com status lida/não lida |
| RF044 | Enviar alertas por e-mail | Alta | Via Resend, incluindo resumo diário às 18h |
| RF045 | Permitir configurar preferências de notificação | Média | Toggles por evento/canal e horário de resumo |

---

## 2. Regras de Negócio (RN001–RN015)

| ID | Regra | Mecanismo de garantia no sistema |
| :--- | :--- | :--- |
| **RN001** | Uma vaga não poderá gerar mais de uma candidatura ativa para a mesma oportunidade | Índice único parcial no PostgreSQL + verificação de `duplicateOfJobId` na criação |
| **RN002** | Toda vaga deverá possuir origem e URL identificável | Campos `sourceId` e `url` `NOT NULL` validados por Zod na ingestão |
| **RN003** | Toda análise deverá estar associada à versão do currículo utilizada | Colunas `resumeId` e `resumeVersion` obrigatórias em `job_analysis` |
| **RN004** | A compatibilidade deverá ser calculada considerando critérios configuráveis | Pesos configuráveis com redistribuição proporcional para campos ausentes |
| **RN005** | Vagas abaixo de 75% não deverão gerar candidaturas automaticamente preparadas, salvo solicitação manual | Worker `application-prepare` filtra `score >= searchConfig.minCompatibilityScore`; endpoint manual permite override explícito |
| **RN006** | Toda candidatura deverá permanecer pendente até aprovação expressa | Estado inicial `DRAFT` -> `PENDING_REVIEW`; worker de envio aceita apenas `APPROVED` |
| **RN007** | A aprovação deverá estar vinculada à versão exata da candidatura revisada | `approvedSnapshot` + `approvedContentHash` SHA-256; qualquer edição invalida a aprovação |
| **RN008** | O envio deverá ser bloqueado quando houver informações obrigatórias não preenchidas | Validador pré-aprovação e pré-envio verifica `missingFields` e `isRequired` |
| **RN009** | Uma candidatura enviada deverá possuir data, hora, plataforma e resultado registrados | `submittedAt`, `executionMode`, `submissionConfirmationRef` e `ApplicationLog` |
| **RN010** | Erros de envio deverão ser registrados e notificados | Captura em `ApplicationLog`, status `FAILED` e enfileiramento em `notifications` |
| **RN011** | CAPTCHA ou autenticação adicional deverão interromper a automação e solicitar intervenção | Adaptador Playwright detecta challenge/MFA, pausa imediatamente e marca `NEEDS_ACTION` |
| **RN012** | Dados profissionais não poderão ser inventados ou alterados pela IA | Prompts restritivos + validação Zod + proibição de alterar `salary`, `seniority` e `experiences` |
| **RN013** | Vagas expiradas ou indisponíveis não poderão ser enviadas | `checkAvailability(jobUrl)` obrigatório antes de submeter; marca vaga como `EXPIRED` |
| **RN014** | Toda execução automatizada deverá produzir logs | Pino estruturado + `application_logs` persistido no banco |
| **RN015** | O usuário poderá pausar a automação a qualquer momento | Flag global `automation_configs.isPaused` verificada antes de buscar ou enviar |

---

## 3. Requisitos Não Funcionais

- **Confiabilidade e Idempotência:** envio de candidaturas com lock transacional e zero reenvio automático em resultados inconclusivos.
- **Desempenho:** pré-filtro determinístico antes de chamar Gemini; chamadas de preparação apenas para vagas elegíveis.
- **Segurança e Privacidade:** armazenamento privado de currículos, hash seguro de senhas, ausência de segredos no frontend, conformidade LGPD.
- **Resiliência:** falha de Resend (e-mail) ou de uma fonte individual de vagas não interrompe o restante do pipeline.
- **Portabilidade:** compatível com Docker Compose (PostgreSQL/Redis) + host CachyOS para execução assistida.

---

## 4. Cenários Obrigatórios de Teste (Matriz de Verificação)

| # | Cenário obrigatório | Camada | Resultado esperado |
| :-: | :--- | :--- | :--- |
| 1 | Upload inválido (extensão/MIME/tamanho) | Unitário + Integração API | Rejeição HTTP 400 sem gravar arquivo |
| 2 | Currículo incompleto (sem formação ou datas) | Unitário + Integração AI | Campos ausentes permanecem `null`/`[]` (RN012) |
| 3 | Resposta JSON inválida do Gemini | Unitário + Integração AI | Zod rejeita, registra falha controlada e não grava análise corrompida |
| 4 | Vaga duplicada (mesma fonte e cross-source) | Unitário + Banco | Deduplicação impede duplicata ou vincula `duplicateOfJobId` |
| 5 | Vaga expirada antes do envio | Integração + Automação | Bloqueia envio, marca vaga `EXPIRED` e notifica usuário (RN013) |
| 6 | Tentativa de envio sem aprovação | Unitário + Integração API/Worker | Bloqueio estrito; apenas `APPROVED` com snapshot íntegro é aceito |
| 7 | Duplo clique na aprovação ou envio concorrente | Integração Banco + Concorrência | Transação / índice único garante uma única execução |
| 8 | Erro durante o envio | Integração + Automação | Registra `FAILED`, grava `ApplicationLog` e notifica |
| 9 | CAPTCHA ou MFA apresentado | Automação Playwright (demo local) | Interrompe sem bypass, transita para `NEEDS_ACTION` e notifica (RN011) |
| 10 | Sessão expirada (auth app ou portal) | Segurança + E2E | Redireciona/retorna 401 no app; pausa para `NEEDS_ACTION` no portal |
| 11 | Falha no envio de notificação por e-mail | Resiliência + Integração | Notificação permanece no dashboard; fluxo principal continua |
| 12 | Fonte de vagas indisponível (timeout/5xx) | Resiliência + Worker | Registra falha na `JobSource` e continua busca nas demais fontes |
| 13 | Resultado de envio inconclusivo | Automação + Worker | Transita para `NEEDS_ACTION`, **não** marca `SUBMITTED` e **não** reenvia |
