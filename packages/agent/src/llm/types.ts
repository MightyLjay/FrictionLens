import type { TokenUsage } from '@fl/shared';
import type { ElementInfo } from '../types';

export type ContentPart =
  | { type: 'text'; text: string }
  | { type: 'image'; mediaType: 'image/jpeg' | 'image/png'; base64: string };

export interface LlmCallResult<T> {
  value: T;
  model: string;
  usage: TokenUsage;
  costUsd: number;
}

export interface DecisionRequest {
  runId: string;
  stepIndex: number;
  systemPrompt: string;
  content: ContentPart[];
  /** Added on the retry after the previous answer failed validation or did not call the tool. */
  correction?: string;
  /** Structured context for scripted providers; the Anthropic provider only uses `content`. */
  context: {
    personaSlug: string;
    journeyKey: string | null;
    url: string;
    elements: ElementInfo[];
    visibleText: string;
    inputMode: string;
    focusedElementId: number | null;
    /** Whether the last keyboard move left a visible focus indicator (null before any key press). */
    focusVisible: boolean | null;
    /** The run's generated test identity (what the persona prompt describes in words). */
    identity: { firstName: string; lastName: string; fullName: string; email: string; phone: string; street: string; city: string; postalCode: string; country: string };
    history: { url: string; actionType: string; targetName: string | null }[];
  };
}

export interface DecisionResponse {
  /** The take_action input, unvalidated. Null when the model did not call the tool. */
  toolInput: unknown;
  text: string;
  stopReason: string | null;
  refused: boolean;
}

export interface JsonRequest {
  purpose: string;
  system: string;
  prompt: string;
  /** JSON schema for structured output (objects need additionalProperties: false). */
  schema: Record<string, unknown>;
  maxTokens: number;
}

export interface TextRequest {
  purpose: string;
  system: string;
  prompt: string;
  maxTokens: number;
}

export interface LlmProvider {
  readonly name: 'anthropic' | 'replay';
  decide(req: DecisionRequest): Promise<LlmCallResult<DecisionResponse>>;
  json(req: JsonRequest): Promise<LlmCallResult<unknown>>;
  text(req: TextRequest): Promise<LlmCallResult<string>>;
}

export class LlmNotConfiguredError extends Error {
  constructor(message = 'AI provider not configured: set ANTHROPIC_API_KEY in .env, or sign in once with `ant auth login`.') {
    super(message);
    this.name = 'LlmNotConfiguredError';
  }
}

export class LlmRefusalError extends Error {
  constructor(purpose: string) {
    super(`The model declined the ${purpose} request.`);
    this.name = 'LlmRefusalError';
  }
}

export const ZERO_USAGE: TokenUsage = { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 };
