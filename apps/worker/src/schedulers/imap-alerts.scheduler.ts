import type { Queue } from 'bullmq';
import { ImapFlow } from 'imapflow';
import { simpleParser } from 'mailparser';
import type { Logger } from 'pino';
import { ingestNormalizedJobsForUser, prisma } from '@job-search/database';
import {
  parseJobAlertEmail,
  type EmailAlertInput,
  type NormalizedJobPayload,
} from '@job-search/integrations';

export interface ImapAlertMessage {
  uid: number;
  email: EmailAlertInput;
}

export interface ProcessImapAlertsResult {
  processedUids: number[];
  createdCount: number;
  duplicateCount: number;
  enqueuedAnalysisCount: number;
}

export async function processImapAlertMessages(
  messages: ImapAlertMessage[],
  userId: string,
  analysisQueue: Queue,
  logger: Logger,
  ingestFn: typeof ingestNormalizedJobsForUser = ingestNormalizedJobsForUser,
): Promise<ProcessImapAlertsResult> {
  if (messages.length === 0) {
    return {
      processedUids: [],
      createdCount: 0,
      duplicateCount: 0,
      enqueuedAnalysisCount: 0,
    };
  }

  const userSources = await prisma.jobSource.findMany({
    where: { userId },
    orderBy: { tier: 'asc' },
  });
  if (userSources.length === 0) {
    return {
      processedUids: [],
      createdCount: 0,
      duplicateCount: 0,
      enqueuedAnalysisCount: 0,
    };
  }

  const fallbackSource = userSources[0]!;
  const processedUids: number[] = [];
  let createdCount = 0;
  let duplicateCount = 0;
  let enqueuedAnalysisCount = 0;

  for (const msg of messages) {
    const parsed = parseJobAlertEmail(msg.email);
    if (parsed.length === 0) {
      continue;
    }

    const byProvider = new Map<string, NormalizedJobPayload[]>();
    for (const item of parsed) {
      const list = byProvider.get(item.provider) ?? [];
      list.push(item.job);
      byProvider.set(item.provider, list);
    }

    const nonDuplicateIds: string[] = [];
    for (const [provider, payloads] of byProvider.entries()) {
      const source =
        userSources.find((s) => s.provider === provider) ?? fallbackSource;
      const result = await ingestFn(
        userId,
        source.id,
        payloads,
      );
      createdCount += result.createdCount;
      duplicateCount += result.duplicateCount;
      nonDuplicateIds.push(...result.nonDuplicateJobIds);

      await prisma.jobSource.update({
        where: { id: source.id },
        data: {
          lastSyncAt: new Date(),
          lastSyncStatus: `IMAP_ALERT (${result.createdCount} novas, ${result.duplicateCount} dup)`,
        },
      });
    }

    const requestedAt = new Date().toISOString();
    for (const jobId of nonDuplicateIds) {
      await analysisQueue.add(
        'analyze-job',
        { jobId, userId, requestedAt },
        {
          jobId: `analyze-${jobId}`,
          attempts: 3,
          backoff: { type: 'exponential', delay: 15_000 },
          removeOnComplete: 100,
          removeOnFail: 100,
        },
      );
      enqueuedAnalysisCount += 1;
    }

    processedUids.push(msg.uid);
  }

  if (processedUids.length > 0) {
    logger.info(
      {
        emailsProcessed: processedUids.length,
        createdCount,
        duplicateCount,
        enqueuedAnalysisCount,
      },
      'IMAP job alert emails ingested',
    );
  }

  return {
    processedUids,
    createdCount,
    duplicateCount,
    enqueuedAnalysisCount,
  };
}

export async function runImapAlertsTick(
  analysisQueue: Queue,
  logger: Logger,
): Promise<ProcessImapAlertsResult | null> {
  if (process.env.IMAP_ENABLED !== 'true') {
    return null;
  }

  const host = process.env.IMAP_HOST?.trim();
  const port = Number.parseInt(process.env.IMAP_PORT ?? '993', 10) || 993;
  const user = process.env.IMAP_USER?.trim();
  const pass = process.env.IMAP_PASS;
  const mailbox = process.env.IMAP_MAILBOX?.trim() || 'INBOX';
  const targetEmail = (process.env.IMAP_USER_EMAIL?.trim() || user || '').toLowerCase();

  if (!host || !user || !pass || !targetEmail) {
    logger.warn(
      'IMAP_ENABLED=true mas IMAP_HOST, IMAP_USER ou IMAP_PASS está ausente',
    );
    return null;
  }

  const dbUser = await prisma.user.findUnique({
    where: { email: targetEmail },
    select: { id: true, deletedAt: true },
  });
  if (!dbUser || dbUser.deletedAt !== null) {
    logger.warn(
      { targetEmail },
      'Usuário para IMAP_USER_EMAIL não encontrado no banco',
    );
    return null;
  }

  const client = new ImapFlow({
    host,
    port,
    secure: port === 993,
    auth: { user, pass },
    logger: false,
  });

  await client.connect();
  try {
    const lock = await client.getMailboxLock(mailbox);
    try {
      const uids = await client.search({ seen: false }, { uid: true });
      if (!uids || uids.length === 0) {
        return {
          processedUids: [],
          createdCount: 0,
          duplicateCount: 0,
          enqueuedAnalysisCount: 0,
        };
      }

      const recentUids = uids.slice(-30);
      const messages: ImapAlertMessage[] = [];

      for await (const msg of client.fetch(
        recentUids,
        { uid: true, source: true },
        { uid: true },
      )) {
        if (!msg.source) continue;
        const parsed = await simpleParser(msg.source);
        messages.push({
          uid: msg.uid,
          email: {
            from: parsed.from?.text ?? undefined,
            subject: parsed.subject ?? undefined,
            html: typeof parsed.html === 'string' ? parsed.html : undefined,
            text: parsed.text ?? undefined,
          },
        });
      }

      const result = await processImapAlertMessages(
        messages,
        dbUser.id,
        analysisQueue,
        logger,
      );

      if (result.processedUids.length > 0) {
        await client.messageFlagsAdd(result.processedUids, ['\\Seen'], {
          uid: true,
        });
      }

      return result;
    } finally {
      lock.release();
    }
  } finally {
    await client.logout().catch(() => undefined);
  }
}

export function startImapAlertsScheduler(
  analysisQueue: Queue,
  logger: Logger,
): () => void {
  if (process.env.IMAP_ENABLED !== 'true') {
    logger.info(
      'IMAP job-alert polling disabled (set IMAP_ENABLED=true in .env to enable)',
    );
    return () => undefined;
  }

  const intervalMinutes = Math.max(
    1,
    Number.parseInt(process.env.IMAP_POLL_INTERVAL_MINUTES ?? '10', 10) || 10,
  );

  let running = false;
  const executeTick = () => {
    if (running) return;
    running = true;
    void runImapAlertsTick(analysisQueue, logger)
      .catch((err) => {
        logger.error({ err }, 'IMAP job-alert poll failed');
      })
      .finally(() => {
        running = false;
      });
  };

  executeTick();
  const timer = setInterval(executeTick, intervalMinutes * 60_000);
  return () => clearInterval(timer);
}
