import type { NormalizedJobPayload } from '../contracts';
import {
  inferContractType,
  inferModality,
  inferSeniority,
  isSafeHttpUrl,
  stripHtml,
} from '../normalizer';

export type EmailAlertProvider =
  | 'LINKEDIN'
  | 'INDEED'
  | 'GUPY'
  | 'INFOJOBS'
  | 'GLASSDOOR'
  | 'CAREER_SITE';

export interface EmailAlertInput {
  from?: string | null;
  subject?: string | null;
  html?: string | null;
  text?: string | null;
}

export interface ParsedEmailAlertJob {
  provider: EmailAlertProvider;
  job: NormalizedJobPayload;
}

interface ExtractedLink {
  rawUrl: string;
  anchorText: string;
  contextText: string;
}

const IGNORED_PATH_MARKERS = [
  'unsubscribe',
  'descadastrar',
  'optout',
  'opt-out',
  'preferences',
  'settings',
  'privacy',
  'help',
  'support',
  '/comm/psettings',
  '/me/profile',
  '/notifications',
  '/alerts/manage',
];

function decodeHtmlEntities(value: string): string {
  return value
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&nbsp;/gi, ' ');
}

function isIgnoredLink(url: string, anchorText: string): boolean {
  const lowerUrl = url.toLowerCase();
  const lowerAnchor = anchorText.toLowerCase();
  return (
    IGNORED_PATH_MARKERS.some((marker) => lowerUrl.includes(marker)) ||
    /^(unsubscribe|cancelar inscrição|gerenciar alertas|privacy|ajuda|saiba mais|ver todos)$/i.test(
      lowerAnchor.trim(),
    )
  );
}

interface CanonicalizedLink {
  provider: EmailAlertProvider;
  url: string;
  externalId: string | null;
  fallbackCompany?: string;
}

function stripTrackingParams(parsed: URL): string {
  const clean = new URL(parsed.toString());
  const keys = Array.from(clean.searchParams.keys());
  for (const key of keys) {
    if (
      key.toLowerCase().startsWith('utm_') ||
      key === 'trk' ||
      key === 'trkEmail' ||
      key === 'refId' ||
      key === 'trackingId' ||
      key === 'midToken' ||
      key === 'midSig' ||
      key === 'lipi' ||
      key === 'eBP' ||
      key === 'from'
    ) {
      clean.searchParams.delete(key);
    }
  }
  return clean.toString();
}

export function canonicalizeJobAlertUrl(
  rawUrl: string,
): CanonicalizedLink | null {
  if (!isSafeHttpUrl(rawUrl)) {
    return null;
  }

  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return null;
  }

  const host = parsed.hostname.toLowerCase();
  const pathname = parsed.pathname;

  // LinkedIn job URLs: /comm/jobs/view/123456 or /jobs/view/123456
  if (host === 'linkedin.com' || host.endsWith('.linkedin.com')) {
    const match = pathname.match(/\/(?:comm\/)?jobs\/view\/(\d+)/i);
    if (!match?.[1]) {
      return null;
    }
    const id = match[1];
    return {
      provider: 'LINKEDIN',
      url: `https://www.linkedin.com/jobs/view/${id}/`,
      externalId: id,
    };
  }

  // Indeed job URLs: viewjob?jk=... or rc/clk?jk=... or pagead/clk?jk=...
  if (host === 'indeed.com' || host.endsWith('.indeed.com') || host.endsWith('.indeed.com.br')) {
    const jk = parsed.searchParams.get('jk') ?? parsed.searchParams.get('vjk');
    const isJobRoute = /\/(viewjob|rc\/clk|pagead\/clk|job\/)/i.test(pathname);
    if (!jk && !isJobRoute) {
      return null;
    }
    if (jk) {
      const targetHost =
        host.startsWith('br.') || host.endsWith('.br')
          ? 'br.indeed.com'
          : 'www.indeed.com';
      return {
        provider: 'INDEED',
        url: `https://${targetHost}/viewjob?jk=${encodeURIComponent(jk)}`,
        externalId: jk,
      };
    }
    return {
      provider: 'INDEED',
      url: stripTrackingParams(parsed),
      externalId: null,
    };
  }

  // Gupy job URLs: https://empresa.gupy.io/jobs/12345 or portal.gupy.io/job/...
  if (host === 'gupy.io' || host.endsWith('.gupy.io') || host.endsWith('.gupy.com.br')) {
    const match = pathname.match(/\/jobs?\/(\d+)/i);
    if (!match?.[1] && !/\/job/i.test(pathname)) {
      return null;
    }
    const subdomain = host.split('.')[0];
    const fallbackCompany =
      subdomain && !['portal', 'www', 'candidate', 'gupy'].includes(subdomain)
        ? subdomain.charAt(0).toUpperCase() + subdomain.slice(1)
        : undefined;
    return {
      provider: 'GUPY',
      url: `${parsed.origin}${pathname}`,
      externalId: match?.[1] ?? null,
      fallbackCompany,
    };
  }

  // InfoJobs job URLs
  if (host === 'infojobs.com.br' || host.endsWith('.infojobs.com.br')) {
    if (!/vaga|emprego|job/i.test(pathname)) {
      return null;
    }
    const idMatch = pathname.match(/__(\d+)\.aspx/i) ?? pathname.match(/(\d{5,})/);
    return {
      provider: 'INFOJOBS',
      url: stripTrackingParams(parsed),
      externalId: idMatch?.[1] ?? null,
    };
  }

  // Glassdoor job URLs
  if (host === 'glassdoor.com' || host.endsWith('.glassdoor.com') || host.endsWith('.glassdoor.com.br')) {
    if (!/job-listing|partner\/jobListing/i.test(pathname + parsed.search)) {
      return null;
    }
    const jl = parsed.searchParams.get('jl') ?? parsed.searchParams.get('jobListingId');
    return {
      provider: 'GLASSDOOR',
      url: stripTrackingParams(parsed),
      externalId: jl ?? null,
    };
  }

  return null;
}

function extractLinksFromHtml(html: string): ExtractedLink[] {
  const links: ExtractedLink[] = [];
  const anchorRegex = /<a\b[^>]*href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  let match: RegExpExecArray | null;
  while ((match = anchorRegex.exec(html)) !== null) {
    const rawUrl = decodeHtmlEntities(match[1] ?? '').trim();
    const anchorText = stripHtml(decodeHtmlEntities(match[2] ?? ''));
    const start = Math.max(0, match.index - 180);
    const end = Math.min(html.length, match.index + match[0].length + 220);
    const contextText = stripHtml(decodeHtmlEntities(html.slice(start, end)));
    links.push({ rawUrl, anchorText, contextText });
  }
  return links;
}

function extractLinksFromText(text: string): ExtractedLink[] {
  const links: ExtractedLink[] = [];
  const lines = text.split(/\r?\n/);
  const urlRegex = /(https?:\/\/[^\s<>"')]+)/gi;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] ?? '';
    let match: RegExpExecArray | null;
    urlRegex.lastIndex = 0;
    while ((match = urlRegex.exec(line)) !== null) {
      const rawUrl = decodeHtmlEntities(match[1] ?? '').replace(/[.,;]+$/, '');
      const prevLine = lines[i - 1] ?? '';
      const nextLine = lines[i + 1] ?? '';
      const anchorText = line.replace(match[0], '').trim() || prevLine.trim();
      const contextText = [prevLine, line, nextLine]
        .map((s) => s.trim())
        .filter(Boolean)
        .join(' — ');
      links.push({ rawUrl, anchorText, contextText });
    }
  }
  return links;
}

function inferTitleAndCompany(
  anchorText: string,
  contextText: string,
  subject: string,
  fallbackCompany?: string,
): { title: string; company: string } {
  const cleanAnchor = anchorText.replace(/\s+/g, ' ').trim();
  const isGenericAnchor =
    cleanAnchor.length < 3 ||
    /^(ver vaga|candidatar-se|apply|apply now|view job|clique aqui|acessar vaga)$/i.test(
      cleanAnchor,
    );

  const candidateText = !isGenericAnchor
    ? cleanAnchor
    : contextText || subject;

  const separators = [' - ', ' | ', ' na ', ' at ', ' em ', ' — ', ' – '];
  for (const sep of separators) {
    const idx = candidateText.indexOf(sep);
    if (idx > 2) {
      const left = candidateText.slice(0, idx).trim();
      const right = candidateText.slice(idx + sep.length).trim();
      const companyPart = right.split(/[•|·,(]/)[0]?.trim();
      if (left.length >= 2 && companyPart && companyPart.length >= 2) {
        return {
          title: left.slice(0, 200),
          company: companyPart.slice(0, 160),
        };
      }
    }
  }

  return {
    title: (isGenericAnchor ? subject || 'Vaga importada de alerta' : cleanAnchor).slice(0, 200),
    company: (fallbackCompany ?? 'Empresa não informada no alerta').slice(0, 160),
  };
}

export function parseJobAlertEmail(input: EmailAlertInput): ParsedEmailAlertJob[] {
  const subject = (input.subject ?? '').trim();
  const html = input.html ?? '';
  const text = input.text ?? '';

  const extracted: ExtractedLink[] = [];
  if (html.trim().length > 0) {
    extracted.push(...extractLinksFromHtml(html));
  }
  if (text.trim().length > 0) {
    extracted.push(...extractLinksFromText(text));
  }

  const results: ParsedEmailAlertJob[] = [];
  const seen = new Set<string>();

  for (const link of extracted) {
    if (isIgnoredLink(link.rawUrl, link.anchorText)) {
      continue;
    }

    const canonical = canonicalizeJobAlertUrl(link.rawUrl);
    if (!canonical) {
      continue;
    }

    const dedupKey = `${canonical.provider}:${canonical.externalId ?? canonical.url}`;
    if (seen.has(dedupKey)) {
      continue;
    }
    seen.add(dedupKey);

    const { title, company } = inferTitleAndCompany(
      link.anchorText,
      link.contextText,
      subject,
      canonical.fallbackCompany,
    );

    const rawDesc = [subject, link.contextText, `Origem do alerta: ${canonical.provider}`]
      .filter((part) => part && part.trim().length > 0)
      .join('\n');
    const description =
      rawDesc.length >= 10 ? rawDesc.slice(0, 50000) : `${title} - ${company}`;

    const fullText = `${title} ${description}`;
    results.push({
      provider: canonical.provider,
      job: {
        externalId: canonical.externalId,
        url: canonical.url,
        title,
        company,
        description,
        modality: inferModality(fullText),
        contractType: inferContractType(fullText),
        seniority: inferSeniority(fullText),
        location: null,
        salaryMin: null,
        salaryMax: null,
        salaryDisclosed: false,
        publishedAt: new Date(),
        expiresAt: null,
      },
    });
  }

  return results;
}
