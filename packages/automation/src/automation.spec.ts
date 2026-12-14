import { createServer, type Server } from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  buildDemoFormHtml,
  BrowserAssistedAdapter,
  checkUrlAvailability,
  detectProtectionChallenge,
  isBlockedInternalHost,
  validatePreSubmissionGuards,
  type BrowserLike,
  type DemoFormKind,
  type PageLike,
} from './index';

function createDomDrivenFakeBrowser(): BrowserLike {
  return {
    async newPage(): Promise<PageLike> {
      let currentHtml = '';
      let currentStatus = 200;
      const values = new Map<string, string>();
      let submitted = false;

      return {
        async goto(url: string) {
          const res = await fetch(url);
          currentStatus = res.status;
          currentHtml = await res.text();
          return { status: () => currentStatus };
        },
        async content() {
          return currentHtml;
        },
        locator(selector: string) {
          return {
            async count() {
              if (selector === 'button[type="submit"], input[type="submit"]') {
                return currentHtml.includes('type="submit"') ? 1 : 0;
              }
              if (selector === '[data-confirmation="true"], #confirmation') {
                return currentHtml.includes('id="confirmation"') ? 1 : 0;
              }
              const nameMatch = selector.match(/\[name="([^"]+)"\]/);
              if (nameMatch?.[1]) {
                return currentHtml.includes(`name="${nameMatch[1]}"`) ? 1 : 0;
              }
              return 0;
            },
            first() {
              return {
                async fill(value: string) {
                  values.set(selector, value);
                },
                async click() {
                  submitted = true;
                },
                async textContent() {
                  if (submitted && currentHtml.includes('CONF-DEMO-2026-001')) {
                    return 'CONF-DEMO-2026-001';
                  }
                  return '';
                },
              };
            },
          };
        },
        async waitForTimeout() {
          return undefined;
        },
        async close() {
          return undefined;
        },
      };
    },
    async close() {
      return undefined;
    },
  };
}

describe('Automation Engine & Guards', () => {
  let server: Server;
  let baseUrl = '';

  beforeAll(async () => {
    server = createServer((req, res) => {
      const kind = (req.url?.replace('/', '') || 'valid') as DemoFormKind;
      if (req.url === '/missing') {
        res.statusCode = 404;
        res.end('Not found');
        return;
      }
      res.setHeader('content-type', 'text/html; charset=utf-8');
      res.end(buildDemoFormHtml(kind));
    });
    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        if (addr && typeof addr === 'object') {
          baseUrl = `http://127.0.0.1:${addr.port}`;
        }
        resolve();
      });
    });
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it('blocks submission in validatePreSubmissionGuards for RN001/RN006/RN007/RN008/RN013/RN015', () => {
    const blocked = validatePreSubmissionGuards({
      status: 'PENDING_REVIEW',
      approvedContentHash: 'abc',
      currentContentHash: 'def',
      jobAvailable: false,
      missingFields: ['coverLetter'],
      hasActiveDuplicate: true,
      automationPaused: true,
    });
    expect(blocked.allowed).toBe(false);
    expect(blocked.reasons.length).toBe(6);

    const allowed = validatePreSubmissionGuards({
      status: 'APPROVED',
      approvedContentHash: 'same-hash',
      currentContentHash: 'same-hash',
      jobAvailable: true,
      missingFields: [],
      hasActiveDuplicate: false,
      automationPaused: false,
    });
    expect(allowed.allowed).toBe(true);
  });

  it('detects CAPTCHA and MFA challenges without attempting bypass (RN011)', () => {
    expect(detectProtectionChallenge('<div class="g-recaptcha"></div>')).toEqual({
      detected: true,
      kind: 'CAPTCHA',
      marker: 'reCAPTCHA',
    });
    expect(detectProtectionChallenge('Please enter your 2FA verification code')).toEqual({
      detected: true,
      kind: 'MFA',
      marker: 'MFA/2FA',
    });
  });

  it('checks real HTTP availability on local demo forms and blocks internal hosts when SSRF guard enabled', async () => {
    const adapter = new BrowserAssistedAdapter();
    expect(await adapter.checkAvailability(`${baseUrl}/valid`)).toBe(true);
    expect(await adapter.checkAvailability(`${baseUrl}/expired`)).toBe(false);
    expect(await adapter.checkAvailability(`${baseUrl}/missing`)).toBe(false);

    expect(isBlockedInternalHost('169.254.169.254')).toBe(true);
    expect(isBlockedInternalHost('127.0.0.1')).toBe(true);
    expect(isBlockedInternalHost('10.0.0.5')).toBe(true);
    expect(isBlockedInternalHost('172.16.1.10')).toBe(true);
    expect(isBlockedInternalHost('boards.greenhouse.io')).toBe(false);
    expect(await checkUrlAvailability(`${baseUrl}/valid`, 5000, true)).toBe(false);
  });

  it('handles valid submit, CAPTCHA pause, expired job, and inconclusive form outcomes', async () => {
    const adapter = new BrowserAssistedAdapter({
      autoSubmitInDemo: true,
      browserLauncher: async () => createDomDrivenFakeBrowser(),
    });

    const baseCtx = {
      applicationId: 'app-1',
      jobId: 'job-1',
      jobTitle: 'Product Owner',
      company: 'Acme',
      executionMode: 'BROWSER_ASSISTED' as const,
      approvedContentHash: 'hash-1',
      coverLetter: 'Carta de apresentação',
      responses: [],
      candidate: { name: 'Maria', email: 'maria@test.local' },
    };

    const ok = await adapter.submit({ ...baseCtx, jobUrl: `${baseUrl}/valid` });
    expect(ok.outcome).toBe('SUBMITTED');
    expect(ok.confirmationRef).toBe('CONF-DEMO-2026-001');

    const captcha = await adapter.submit({ ...baseCtx, jobUrl: `${baseUrl}/captcha` });
    expect(captcha.outcome).toBe('NEEDS_ACTION');
    expect(captcha.eventType).toBe('HUMAN_INTERVENTION_REQUIRED');

    const expired = await adapter.submit({ ...baseCtx, jobUrl: `${baseUrl}/expired` });
    expect(expired.outcome).toBe('FAILED');
    expect(expired.eventType).toBe('SUBMISSION_FAILED');

    const inconclusive = await adapter.submit({
      ...baseCtx,
      jobUrl: `${baseUrl}/inconclusive`,
    });
    expect(inconclusive.outcome).toBe('NEEDS_ACTION');
    expect(inconclusive.eventType).toBe('INCONCLUSIVE_RESULT');
  });
});
