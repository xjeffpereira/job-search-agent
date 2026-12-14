import { describe, expect, it } from 'vitest';
import { QUEUE_NAMES } from './queues';

describe('worker queue definitions', () => {
  it('defines all 6 required BullMQ queues', () => {
    expect(Object.values(QUEUE_NAMES)).toEqual([
      'job-search',
      'job-analysis',
      'application-prepare',
      'application-submit',
      'notifications',
      'daily-summary',
    ]);
  });
});
