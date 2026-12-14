'use client';

import { useCallback, useEffect, useState } from 'react';
import type { HealthResponse } from '@job-search/shared';
import { fetchHealthStatus } from '@/services/api';

export function useHealth() {
  const [data, setData] = useState<HealthResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const health = await fetchHealthStatus();
      setData(health);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha ao consultar API');
      setData(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  return { data, loading, error, reload };
}
