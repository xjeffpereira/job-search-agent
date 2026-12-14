import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { config as loadEnv } from 'dotenv';
import { PrismaClient } from '@prisma/client';
import { hashPassword } from '@job-search/shared/server';

const rootEnvPath = resolve(__dirname, '../../../.env');
if (!process.env.DATABASE_URL && existsSync(rootEnvPath)) {
  loadEnv({ path: rootEnvPath });
}

if (process.env.NODE_ENV === 'production') {
  throw new Error('Development seed must never run in production.');
}

const prisma = new PrismaClient();

const DEFAULT_SOURCES = [
  {
    provider: 'CAREER_SITE' as const,
    displayName: 'Sites de Empresas e ATS Públicos',
    tier: 'TIER_1_AUTHORIZED' as const,
    integrationMethod: 'OFFICIAL_API' as const,
    searchAvailable: true,
    applyMode: 'BROWSER_ASSISTED' as const,
    requiresAuth: false,
    limitations: [
      'Cobertura depende de boards públicos (Greenhouse, Lever, Ashby, Workable) ou feeds RSS/JSON-LD autorizados.',
    ],
  },
  {
    provider: 'GUPY' as const,
    displayName: 'Gupy',
    tier: 'TIER_2_ASSISTED' as const,
    integrationMethod: 'ASSISTED_ONLY' as const,
    searchAvailable: false,
    applyMode: 'BROWSER_ASSISTED' as const,
    requiresAuth: true,
    limitations: [
      'API oficial da Gupy é voltada a clientes/parceiros B2B, sem API pública para busca individual.',
      'Suporta ingestão por URL manual/alerta e candidatura assistida sem scraping.',
    ],
  },
  {
    provider: 'LINKEDIN' as const,
    displayName: 'LinkedIn',
    tier: 'TIER_2_ASSISTED' as const,
    integrationMethod: 'ASSISTED_ONLY' as const,
    searchAvailable: false,
    applyMode: 'BROWSER_ASSISTED' as const,
    requiresAuth: true,
    limitations: [
      'Sem API pública para busca e envio automatizado por candidatos individuais.',
      'Suporta ingestão via alertas de e-mail / URL manual e fluxo assistido com sessão do usuário.',
    ],
  },
  {
    provider: 'INDEED' as const,
    displayName: 'Indeed',
    tier: 'TIER_2_ASSISTED' as const,
    integrationMethod: 'ASSISTED_ONLY' as const,
    searchAvailable: false,
    applyMode: 'MANUAL' as const,
    requiresAuth: false,
    limitations: [
      'API do Indeed exige credenciais de programa/parceiro aprovado.',
      'Suporta ingestão por URL/alerta e abertura manual assistida.',
    ],
  },
  {
    provider: 'INFOJOBS' as const,
    displayName: 'InfoJobs',
    tier: 'TIER_2_ASSISTED' as const,
    integrationMethod: 'ASSISTED_ONLY' as const,
    searchAvailable: false,
    applyMode: 'MANUAL' as const,
    requiresAuth: true,
    limitations: [
      'Sem integração pública aberta para candidatos individuais.',
      'Suporta ingestão manual e acompanhamento no dashboard.',
    ],
  },
  {
    provider: 'GLASSDOOR' as const,
    displayName: 'Glassdoor',
    tier: 'TIER_2_ASSISTED' as const,
    integrationMethod: 'ASSISTED_ONLY' as const,
    searchAvailable: false,
    applyMode: 'MANUAL' as const,
    requiresAuth: true,
    limitations: [
      'Sem API pública aberta para busca/envio individual.',
      'Suporta ingestão manual por URL e abertura assistida.',
    ],
  },
];

async function main(): Promise<void> {
  const devEmail = 'dev@jobsearch.local';
  const passwordHash = await hashPassword('DevPassword123!');
  const now = new Date();

  const user = await prisma.user.upsert({
    where: { email: devEmail },
    update: {
      name: 'Dev User',
      deletedAt: null,
    },
    create: {
      email: devEmail,
      name: 'Dev User',
      passwordHash,
      lgpdConsentAt: now,
      aiDataDisclosureAcceptedAt: now,
    },
  });

  await prisma.professionalProfile.upsert({
    where: { userId: user.id },
    update: {},
    create: {
      userId: user.id,
      headline: 'Product Owner | Business Analyst | Analista de Requisitos',
      summary: 'Perfil inicial configurado para recolocação profissional.',
      targetRoles: [
        'Product Owner',
        'Business Analyst',
        'Analista de Requisitos',
        'Analista de Sistemas',
      ],
      seniorityLevels: ['JUNIOR', 'PLENO'],
      workModalities: ['REMOTE'],
      contractTypes: ['CLT', 'PJ'],
      salaryMin: 6353,
      salaryMax: 8453,
      currency: 'BRL',
      location: 'Brasil',
      languages: [{ name: 'Português', level: 'Nativo' }],
    },
  });

  const existingSearchConfig = await prisma.searchConfig.findFirst({
    where: { userId: user.id, name: 'Busca Principal MVP' },
  });

  if (!existingSearchConfig) {
    await prisma.searchConfig.create({
      data: {
        userId: user.id,
        name: 'Busca Principal MVP',
        roles: [
          'Product Owner',
          'Business Analyst',
          'Analista de Requisitos',
          'Analista de Sistemas',
        ],
        keywords: ['Scrum', 'Requisitos', 'Produto'],
        excludedKeywords: [],
        seniorities: ['JUNIOR', 'PLENO'],
        modalities: ['REMOTE'],
        contractTypes: ['CLT', 'PJ'],
        salaryMin: 6353,
        salaryMax: 8453,
        location: 'Brasil',
        language: 'Português',
        minCompatibilityScore: 75,
        intervalMinutes: 120,
        isActive: true,
        isPaused: false,
      },
    });
  }

  for (const source of DEFAULT_SOURCES) {
    await prisma.jobSource.upsert({
      where: {
        userId_provider: {
          userId: user.id,
          provider: source.provider,
        },
      },
      update: {
        displayName: source.displayName,
        tier: source.tier,
        integrationMethod: source.integrationMethod,
        searchAvailable: source.searchAvailable,
        applyMode: source.applyMode,
        requiresAuth: source.requiresAuth,
        limitations: source.limitations,
      },
      create: {
        userId: user.id,
        ...source,
        isEnabled: source.tier === 'TIER_1_AUTHORIZED',
      },
    });
  }

  await prisma.notificationConfig.upsert({
    where: { userId: user.id },
    update: {},
    create: {
      userId: user.id,
      emailEnabled: true,
      dashboardEnabled: true,
      notifyNewCompatibleJob: true,
      notifyPendingApproval: true,
      notifySubmissionResult: true,
      notifyNeedsAction: true,
      dailySummaryHour: 18,
      timezone: 'America/Sao_Paulo',
    },
  });

  await prisma.automationConfig.upsert({
    where: { userId: user.id },
    update: {},
    create: {
      userId: user.id,
      automationEnabled: false,
      defaultMode: 'BROWSER_ASSISTED',
      maxApplicationsPerDay: 5,
      isPaused: false,
    },
  });

  console.log(
    JSON.stringify({
      event: 'db:seed',
      status: 'ok',
      seededUserEmail: user.email,
      sourcesCount: DEFAULT_SOURCES.length,
    }),
  );
}

main()
  .catch((error) => {
    console.error('Seed failed:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
