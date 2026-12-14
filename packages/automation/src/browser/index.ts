import type { LaunchOptions } from 'playwright';

export interface AssistedBrowserOptions {
  headless?: boolean;
  slowMoMs?: number;
}

export function buildAssistedLaunchOptions(
  options: AssistedBrowserOptions = {},
): LaunchOptions {
  return {
    headless: options.headless ?? false,
    slowMo: options.slowMoMs ?? 50,
  };
}
