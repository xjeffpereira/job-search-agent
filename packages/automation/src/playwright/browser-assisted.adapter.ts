import { chromium } from 'playwright';
import type {
  ApprovedApplicationContext,
  ExecutionAdapter,
  SubmissionResult,
} from '../types';
import {
  checkUrlAvailability,
  detectProtectionChallenge,
  isJobClosedContent,
} from './captcha-detector';

export interface PageLike {
  goto(url: string, options?: { timeout?: number; waitUntil?: 'domcontentloaded' | 'load' }): Promise<{ status(): number } | null>;
  content(): Promise<string>;
  locator(selector: string): {
    count(): Promise<number>;
    first(): {
      fill(value: string, options?: { timeout?: number }): Promise<void>;
      click(options?: { timeout?: number }): Promise<void>;
      textContent(options?: { timeout?: number }): Promise<string | null>;
    };
  };
  waitForTimeout?(ms: number): Promise<void>;
  close(): Promise<void>;
}

export interface BrowserLike {
  newPage(): Promise<PageLike>;
  close(): Promise<void>;
}

export interface BrowserAssistedOptions {
  timeoutMs?: number;
  headless?: boolean;
  autoSubmitInDemo?: boolean;
  browserLauncher?: () => Promise<BrowserLike>;
}

export class BrowserAssistedAdapter implements ExecutionAdapter {
  readonly mode = 'BROWSER_ASSISTED' as const;
  private readonly timeoutMs: number;
  private readonly headless: boolean;
  private readonly autoSubmitInDemo: boolean;
  private readonly browserLauncher?: () => Promise<BrowserLike>;

  constructor(options: BrowserAssistedOptions = {}) {
    this.timeoutMs = options.timeoutMs ?? 30_000;
    this.headless = options.headless ?? process.env.NODE_ENV === 'test';
    this.autoSubmitInDemo = options.autoSubmitInDemo ?? false;
    this.browserLauncher = options.browserLauncher;
  }

  private async launchBrowser(): Promise<BrowserLike> {
    if (this.browserLauncher) {
      return this.browserLauncher();
    }
    const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH;
    return chromium.launch({
      headless: this.headless,
      ...(executablePath ? { executablePath } : {}),
    }) as unknown as Promise<BrowserLike>;
  }

  async checkAvailability(jobUrl: string): Promise<boolean> {
    return checkUrlAvailability(jobUrl, Math.min(this.timeoutMs, 10_000));
  }

  async submit(ctx: ApprovedApplicationContext): Promise<SubmissionResult> {
    let browser: BrowserLike | null = null;
    try {
      browser = await this.launchBrowser();
      const page = await browser.newPage();
      const response = await page.goto(ctx.jobUrl, {
        timeout: this.timeoutMs,
        waitUntil: 'domcontentloaded',
      });

      if (response && response.status() >= 400) {
        return {
          outcome: 'FAILED',
          eventType: 'SUBMISSION_FAILED',
          reason: `Portal retornou HTTP ${response.status()} (vaga indisponível)`,
        };
      }

      const html = await page.content();
      if (isJobClosedContent(html)) {
        return {
          outcome: 'FAILED',
          eventType: 'SUBMISSION_FAILED',
          reason: 'Vaga encerrada ou indisponível no portal de destino (RN013)',
        };
      }

      const protection = detectProtectionChallenge(html);
      if (protection.detected) {
        return {
          outcome: 'NEEDS_ACTION',
          eventType: 'HUMAN_INTERVENTION_REQUIRED',
          reason: `Proteção detectada (${protection.marker}). Intervenção humana necessária sem contorno (RN011).`,
          metadata: {
            kind: protection.kind,
            marker: protection.marker,
            jobUrl: ctx.jobUrl,
          },
        };
      }

      await this.fillIfPresent(page, 'input[name="name"]', ctx.candidate.name);
      await this.fillIfPresent(page, 'input[name="email"]', ctx.candidate.email);
      await this.fillIfPresent(
        page,
        'textarea[name="coverLetter"]',
        ctx.coverLetter,
      );

      for (const item of ctx.responses) {
        const safeKey = item.questionKey.replace(/["\\]/g, '\\$&');
        await this.fillIfPresent(
          page,
          `[name="${safeKey}"]`,
          item.answerText,
        );
      }

      if (!this.autoSubmitInDemo) {
        return {
          outcome: 'NEEDS_ACTION',
          eventType: 'HUMAN_INTERVENTION_REQUIRED',
          reason:
            'Formulário pré-preenchido em modo BROWSER_ASSISTED. Conclua o envio e informe a confirmação.',
          metadata: { jobUrl: ctx.jobUrl },
        };
      }

      const submitBtn = page.locator('button[type="submit"], input[type="submit"]');
      if ((await submitBtn.count()) === 0) {
        return {
          outcome: 'NEEDS_ACTION',
          eventType: 'INCONCLUSIVE_RESULT',
          reason:
            'Botão de envio não localizado; não repetir automaticamente (RN009/RN010).',
        };
      }

      await submitBtn.first().click({ timeout: this.timeoutMs });
      if (page.waitForTimeout) {
        await page.waitForTimeout(150);
      }

      const confirmation = page.locator('[data-confirmation="true"], #confirmation');
      if ((await confirmation.count()) > 0) {
        const text = (
          await confirmation.first().textContent({ timeout: 2000 })
        )?.trim();
        if (text) {
          return {
            outcome: 'SUBMITTED',
            eventType: 'SUBMITTED_CONFIRMED',
            confirmationRef: text,
            reason: 'Candidatura confirmada pelo formulário de destino',
          };
        }
      }

      return {
        outcome: 'NEEDS_ACTION',
        eventType: 'INCONCLUSIVE_RESULT',
        reason:
          'Envio executado sem confirmação confiável; não repetir automaticamente (RN009/RN010).',
      };
    } catch (error) {
      return {
        outcome: 'FAILED',
        eventType: 'SUBMISSION_FAILED',
        reason:
          error instanceof Error
            ? `Erro na execução Playwright: ${error.message}`
            : 'Erro desconhecido na execução Playwright',
      };
    } finally {
      if (browser) {
        await browser.close().catch(() => undefined);
      }
    }
  }

  private async fillIfPresent(
    page: PageLike,
    selector: string,
    value: string,
  ): Promise<void> {
    const locator = page.locator(selector);
    if ((await locator.count()) > 0 && value.length > 0) {
      await locator.first().fill(value, { timeout: 5000 });
    }
  }
}
