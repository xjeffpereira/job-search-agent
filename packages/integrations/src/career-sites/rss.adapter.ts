import type { NormalizedJobPayload } from '../contracts';
import {
  inferContractType,
  inferModality,
  inferSeniority,
  isSafeHttpUrl,
  stripHtml,
} from '../normalizer';

function extractTag(block: string, tagName: string): string | null {
  const regex = new RegExp(
    `<${tagName}[^>]*>(?:<!\\[CDATA\\[)?([\\s\\S]*?)(?:\\]\\]>)?<\\/${tagName}>`,
    'i',
  );
  const match = regex.exec(block);
  return match ? match[1].trim() : null;
}

export async function fetchRssFeedJobs(
  feedUrl: string,
  fetchImpl: typeof fetch = fetch,
  timeoutMs = 10000,
): Promise<NormalizedJobPayload[]> {
  if (!isSafeHttpUrl(feedUrl)) {
    throw new Error(`Invalid RSS feed URL: ${feedUrl}`);
  }

  const response = await fetchImpl(feedUrl, {
    signal: AbortSignal.timeout(timeoutMs),
    headers: { accept: 'application/rss+xml, application/xml, text/xml' },
  });

  if (!response.ok) {
    throw new Error(`RSS feed "${feedUrl}" returned HTTP ${response.status}`);
  }

  const xml = await response.text();
  const host = new URL(feedUrl).hostname;
  const items = xml.match(/<item\b[\s\S]*?<\/item>/gi) ?? [];

  const results: NormalizedJobPayload[] = [];
  for (const item of items) {
    const title = stripHtml(extractTag(item, 'title') ?? '');
    const link = extractTag(item, 'link') ?? '';
    const guid = extractTag(item, 'guid') ?? link;
    const rawDesc = extractTag(item, 'description') ?? title;
    const pubDate = extractTag(item, 'pubDate');
    const description = stripHtml(rawDesc);

    if (!title || !isSafeHttpUrl(link)) {
      continue;
    }

    const combined = `${title} ${description}`;
    results.push({
      externalId: guid ? `rss:${host}:${guid}` : null,
      url: link,
      title,
      company: host,
      description,
      modality: inferModality(combined),
      contractType: inferContractType(combined),
      seniority: inferSeniority(combined),
      location: null,
      salaryMin: null,
      salaryMax: null,
      salaryDisclosed: false,
      publishedAt: pubDate && !Number.isNaN(Date.parse(pubDate)) ? new Date(pubDate) : null,
      expiresAt: null,
    });
  }

  return results;
}
