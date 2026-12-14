import type { NormalizedJobPayload } from '../contracts';
import {
  inferContractType,
  inferModality,
  inferSeniority,
  isSafeHttpUrl,
  stripHtml,
} from '../normalizer';

interface GreenhouseJob {
  id: number;
  title: string;
  absolute_url: string;
  location?: { name?: string };
  content?: string;
  updated_at?: string;
}

export async function fetchGreenhouseBoardJobs(
  boardToken: string,
  fetchImpl: typeof fetch = fetch,
  timeoutMs = 10000,
): Promise<NormalizedJobPayload[]> {
  const safeToken = encodeURIComponent(boardToken.trim());
  const url = `https://boards-api.greenhouse.io/v1/boards/${safeToken}/jobs?content=true`;

  const response = await fetchImpl(url, {
    signal: AbortSignal.timeout(timeoutMs),
    headers: { accept: 'application/json' },
  });

  if (!response.ok) {
    throw new Error(`Greenhouse board "${boardToken}" returned HTTP ${response.status}`);
  }

  const data = (await response.json()) as { jobs?: GreenhouseJob[] };
  const jobs = Array.isArray(data.jobs) ? data.jobs : [];

  return jobs
    .filter((item) => item.title && item.absolute_url && isSafeHttpUrl(item.absolute_url))
    .map((item) => {
      const description = stripHtml(item.content ?? item.title);
      const location = item.location?.name?.trim() || null;
      const combined = `${item.title} ${location ?? ''} ${description}`;
      return {
        externalId: `greenhouse:${boardToken}:${item.id}`,
        url: item.absolute_url,
        title: item.title.trim(),
        company: boardToken.trim(),
        description,
        modality: inferModality(combined),
        contractType: inferContractType(combined),
        seniority: inferSeniority(combined),
        location,
        salaryMin: null,
        salaryMax: null,
        salaryDisclosed: false,
        publishedAt: item.updated_at ? new Date(item.updated_at) : null,
        expiresAt: null,
      };
    });
}
