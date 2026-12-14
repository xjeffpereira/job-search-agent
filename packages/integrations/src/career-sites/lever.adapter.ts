import type { NormalizedJobPayload } from '../contracts';
import {
  inferContractType,
  inferModality,
  inferSeniority,
  isSafeHttpUrl,
  stripHtml,
} from '../normalizer';

interface LeverPosting {
  id: string;
  text: string;
  hostedUrl: string;
  createdAt?: number;
  descriptionPlain?: string;
  description?: string;
  categories?: {
    location?: string;
    commitment?: string;
  };
  workplaceType?: string;
}

export async function fetchLeverSiteJobs(
  siteSlug: string,
  fetchImpl: typeof fetch = fetch,
  timeoutMs = 10000,
): Promise<NormalizedJobPayload[]> {
  const safeSlug = encodeURIComponent(siteSlug.trim());
  const url = `https://api.lever.co/v0/postings/${safeSlug}?mode=json`;

  const response = await fetchImpl(url, {
    signal: AbortSignal.timeout(timeoutMs),
    headers: { accept: 'application/json' },
  });

  if (!response.ok) {
    throw new Error(`Lever site "${siteSlug}" returned HTTP ${response.status}`);
  }

  const postings = (await response.json()) as LeverPosting[];
  if (!Array.isArray(postings)) {
    return [];
  }

  return postings
    .filter((item) => item.text && item.hostedUrl && isSafeHttpUrl(item.hostedUrl))
    .map((item) => {
      const description = stripHtml(
        item.descriptionPlain || item.description || item.text,
      );
      const location = item.categories?.location?.trim() || null;
      const combined = `${item.text} ${item.workplaceType ?? ''} ${location ?? ''} ${description}`;
      return {
        externalId: `lever:${siteSlug}:${item.id}`,
        url: item.hostedUrl,
        title: item.text.trim(),
        company: siteSlug.trim(),
        description,
        modality: inferModality(combined),
        contractType: inferContractType(`${item.categories?.commitment ?? ''} ${combined}`),
        seniority: inferSeniority(combined),
        location,
        salaryMin: null,
        salaryMax: null,
        salaryDisclosed: false,
        publishedAt: item.createdAt ? new Date(item.createdAt) : null,
        expiresAt: null,
      };
    });
}
