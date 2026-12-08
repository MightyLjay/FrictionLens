// Model prices in US dollars per million tokens (Anthropic first-party rates, November 2026).
// Override with MODEL_PRICING_JSON, e.g. {"claude-sonnet-5-5":{"input":2,"output":10}}.

export interface ModelPrice {
  input: number;
  output: number;
  /** Price of tokens read from the prompt cache. */
  cacheRead: number;
  /** Price of tokens written to the 5-minute prompt cache (1.25 × input). */
  cacheWrite: number;
}

const price = (input: number, output: number, cacheRead?: number): ModelPrice => ({
  input,
  output,
  cacheRead: cacheRead ?? input * 0.1,
  cacheWrite: input * 1.25,
});

export const MODEL_PRICES: Record<string, ModelPrice> = {
  'claude-opus-5-5': price(4, 20, 0.2),
  'claude-sonnet-5-5': price(2, 10, 0.1),
  'claude-sonnet-5': price(2, 10),
  'claude-haiku-5-5': price(0.1, 0.5),
  'claude-haiku-4-5': price(1, 5),
  'claude-sonnet-4-6': price(3, 15),
  'claude-opus-4-8': price(5, 25),
};

const FALLBACK_PRICE = price(2, 10);

let overrides: Record<string, Partial<ModelPrice>> | null = null;

function loadOverrides(): Record<string, Partial<ModelPrice>> {
  if (overrides) return overrides;
  overrides = {};
  const raw = typeof process !== 'undefined' ? process.env.MODEL_PRICING_JSON : undefined;
  if (raw) {
    try {
      overrides = JSON.parse(raw) as Record<string, Partial<ModelPrice>>;
    } catch {
      overrides = {};
    }
  }
  return overrides;
}

export function modelPrice(model: string): ModelPrice {
  const base = MODEL_PRICES[model] ?? FALLBACK_PRICE;
  const o = loadOverrides()[model];
  return o ? { ...base, ...o } : base;
}

export interface TokenUsage {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens?: number;
  cacheWriteTokens?: number;
}

export function costUsd(model: string, usage: TokenUsage): number {
  const p = modelPrice(model);
  const cost =
    (usage.inputTokens * p.input +
      usage.outputTokens * p.output +
      (usage.cacheReadTokens ?? 0) * p.cacheRead +
      (usage.cacheWriteTokens ?? 0) * p.cacheWrite) /
    1_000_000;
  return Math.round(cost * 1_000_000) / 1_000_000;
}
