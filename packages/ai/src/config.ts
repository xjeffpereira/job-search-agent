import { GoogleGenAI } from '@google/genai';
import { z } from 'zod';

export const geminiConfigSchema = z.object({
  apiKey: z.string().min(1, 'GEMINI_API_KEY is required'),
  model: z.string().min(1).default('gemini-3.5-flash-lite'),
});

export type GeminiConfig = z.infer<typeof geminiConfigSchema>;

export function parseGeminiConfig(env: NodeJS.ProcessEnv = process.env): GeminiConfig {
  return geminiConfigSchema.parse({
    apiKey: env.GEMINI_API_KEY,
    model: env.GEMINI_MODEL || 'gemini-3.5-flash-lite',
  });
}

export function createGeminiClient(config: GeminiConfig): GoogleGenAI {
  return new GoogleGenAI({ apiKey: config.apiKey });
}
