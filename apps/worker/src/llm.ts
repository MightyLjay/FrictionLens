// The AI provider for this worker process. LLM_PROVIDER=replay swaps in the scripted demo
// shop policy: it is for tests and the demo seed only, never for real customer sites.
import { createAnthropicProvider, demoShopPolicy, ReplayProvider, type LlmProvider } from '@fl/agent';

let provider: LlmProvider | null = null;

export function createProvider(): LlmProvider {
  return process.env.LLM_PROVIDER === 'replay' ? new ReplayProvider({ policy: demoShopPolicy }) : createAnthropicProvider();
}

export function sharedProvider(): LlmProvider {
  provider ??= createProvider();
  return provider;
}

/** For tests. */
export function setSharedProvider(p: LlmProvider | null): void {
  provider = p;
}
