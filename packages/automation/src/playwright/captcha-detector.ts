export interface ProtectionDetectionResult {
  detected: boolean;
  kind?: 'CAPTCHA' | 'MFA' | 'LOGIN_REQUIRED';
  marker?: string;
}

const CAPTCHA_PATTERNS: Array<{ pattern: RegExp; marker: string }> = [
  { pattern: /g-recaptcha|recaptcha/i, marker: 'reCAPTCHA' },
  { pattern: /h-captcha|hcaptcha/i, marker: 'hCaptcha' },
  { pattern: /cf-turnstile|challenges\.cloudflare\.com/i, marker: 'Cloudflare Turnstile' },
  { pattern: /verify you are human|não sou um robô|i am not a robot/i, marker: 'Human verification' },
];

const MFA_PATTERNS: Array<{ pattern: RegExp; marker: string }> = [
  { pattern: /two-factor|2fa|código de verificação|verification code|authenticator/i, marker: 'MFA/2FA' },
  { pattern: /one-time password|\botp\b/i, marker: 'OTP' },
];

const LOGIN_PATTERNS: Array<{ pattern: RegExp; marker: string }> = [
  { pattern: /sign in to apply|faça login para se candidatar|log in to continue/i, marker: 'Login required' },
];

const CLOSED_JOB_PATTERNS: RegExp[] = [
  /vaga encerrada/i,
  /vaga expirada/i,
  /no longer accepting applications/i,
  /job is closed/i,
  /position has been filled/i,
];

export function detectProtectionChallenge(
  htmlOrText: string,
): ProtectionDetectionResult {
  for (const item of CAPTCHA_PATTERNS) {
    if (item.pattern.test(htmlOrText)) {
      return { detected: true, kind: 'CAPTCHA', marker: item.marker };
    }
  }
  for (const item of MFA_PATTERNS) {
    if (item.pattern.test(htmlOrText)) {
      return { detected: true, kind: 'MFA', marker: item.marker };
    }
  }
  for (const item of LOGIN_PATTERNS) {
    if (item.pattern.test(htmlOrText)) {
      return { detected: true, kind: 'LOGIN_REQUIRED', marker: item.marker };
    }
  }
  return { detected: false };
}

export function isJobClosedContent(htmlOrText: string): boolean {
  return CLOSED_JOB_PATTERNS.some((pattern) => pattern.test(htmlOrText));
}

export function isBlockedInternalHost(hostname: string): boolean {
  const host = hostname.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host === '0.0.0.0' ||
    host === '::1' ||
    host === '::' ||
    host.startsWith('fe80:') ||
    host.startsWith('fc') ||
    host.startsWith('fd')
  ) {
    return true;
  }

  const ipv4Match = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!ipv4Match) {
    return false;
  }
  const a = Number(ipv4Match[1]);
  const b = Number(ipv4Match[2]);
  if (a === 127 || a === 10 || a === 0) {
    return true;
  }
  if (a === 169 && b === 254) {
    return true;
  }
  if (a === 192 && b === 168) {
    return true;
  }
  if (a === 172 && b >= 16 && b <= 31) {
    return true;
  }
  return false;
}

export async function checkUrlAvailability(
  jobUrl: string,
  timeoutMs = 10_000,
  blockInternalHosts = process.env.NODE_ENV === 'production',
): Promise<boolean> {
  if (!/^https?:\/\//i.test(jobUrl)) {
    return false;
  }
  try {
    const parsed = new URL(jobUrl);
    if (blockInternalHosts && isBlockedInternalHost(parsed.hostname)) {
      return false;
    }
  } catch {
    return false;
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(jobUrl, {
      method: 'GET',
      signal: controller.signal,
    });
    if (!response.ok) {
      return false;
    }
    const html = await response.text();
    return !isJobClosedContent(html);
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}
