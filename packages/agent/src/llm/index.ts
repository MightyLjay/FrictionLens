import { loadConfigWithSource, loadCredentials } from '@anthropic-ai/sdk/core/credentials';
import { AnthropicProvider, type AnthropicModels } from './anthropic';
import type { LlmProvider } from './types';

export * from './types';
export { AnthropicProvider, FALLBACK_BETA } from './anthropic';
export { ReplayProvider, findElement } from './replay';
export type { DecisionPolicy, ElementQuery, PolicyContext, PolicyDecision, PolicyFinding } from './replay';

export function modelsFromEnv(): AnthropicModels {
  const effort = (process.env.AGENT_EFFORT || 'low').toLowerCase();
  return {
    agent: process.env.AGENT_MODEL || 'claude-sonnet-5-5',
    fast: process.env.FAST_MODEL || 'claude-haiku-5-5',
    report: process.env.REPORT_MODEL || 'claude-sonnet-5-5',
    effort: effort === 'high' || effort === 'medium' ? effort : 'low',
  };
}

/**
 * Whether Anthropic credentials can be resolved: ANTHROPIC_API_KEY / ANTHROPIC_AUTH_TOKEN,
 * or a profile saved by `ant auth login` (the SDK reads it on the first request).
 */
export async function anthropicCredentialsAvailable(): Promise<boolean> {
  if (process.env.ANTHROPIC_API_KEY?.trim() || process.env.ANTHROPIC_AUTH_TOKEN?.trim()) return true;
  try {
    const loaded = await loadConfigWithSource();
    if (loaded?.fromFile) return true;
  } catch {
    // no profile
  }
  try {
    return (await loadCredentials()) !== null;
  } catch {
    return false;
  }
}

export interface LlmStatus {
  provider: 'anthropic' | 'replay';
  configured: boolean;
  models: AnthropicModels;
}

export async function llmStatus(): Promise<LlmStatus> {
  const provider = process.env.LLM_PROVIDER === 'replay' ? 'replay' : 'anthropic';
  return {
    provider,
    configured: provider === 'replay' ? true : await anthropicCredentialsAvailable(),
    models: modelsFromEnv(),
  };
}

/** The production provider (Anthropic) built from environment variables. */
export function createAnthropicProvider(): LlmProvider {
  return new AnthropicProvider(modelsFromEnv());
}
