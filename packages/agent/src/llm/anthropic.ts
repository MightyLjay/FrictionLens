// Anthropic provider. Uses the beta Messages API so Sonnet/Opus requests get server-side
// refusal fallbacks ("fallbacks: default"); models without fallback support simply run alone.
import Anthropic from '@anthropic-ai/sdk';
import type {
  BetaContentBlockParam,
  BetaMessage,
  BetaTool,
  BetaUsage,
} from '@anthropic-ai/sdk/resources/beta/messages/messages';
import { costUsd, type TokenUsage } from '@fl/shared';
import { TAKE_ACTION_TOOL, TAKE_ACTION_TOOL_NAME } from '../tool';
import {
  LlmRefusalError,
  type ContentPart,
  type DecisionRequest,
  type DecisionResponse,
  type JsonRequest,
  type LlmCallResult,
  type LlmProvider,
  type TextRequest,
} from './types';

export const FALLBACK_BETA = 'server-side-fallback-2026-07-01';

export interface AnthropicModels {
  agent: string;
  fast: string;
  report: string;
  effort: 'low' | 'medium' | 'high';
}

function toUsage(u: BetaUsage): TokenUsage {
  return {
    inputTokens: u.input_tokens ?? 0,
    outputTokens: u.output_tokens ?? 0,
    cacheReadTokens: u.cache_read_input_tokens ?? 0,
    cacheWriteTokens: u.cache_creation_input_tokens ?? 0,
  };
}

function toBlocks(parts: ContentPart[]): BetaContentBlockParam[] {
  return parts.map((p) =>
    p.type === 'text'
      ? { type: 'text', text: p.text }
      : { type: 'image', source: { type: 'base64', media_type: p.mediaType, data: p.base64 } },
  );
}

function textOf(message: BetaMessage): string {
  return message.content
    .flatMap((b) => (b.type === 'text' ? [b.text] : []))
    .join('\n')
    .trim();
}

export class AnthropicProvider implements LlmProvider {
  readonly name = 'anthropic' as const;
  private readonly client: Anthropic;

  constructor(
    private readonly models: AnthropicModels,
    client?: Anthropic,
  ) {
    this.client = client ?? new Anthropic({ maxRetries: 3, timeout: 120_000 });
  }

  private result<T>(message: BetaMessage, fallbackModel: string, value: T): LlmCallResult<T> {
    const usage = toUsage(message.usage);
    const model = message.model || fallbackModel;
    return { value, model, usage, costUsd: costUsd(model, usage) };
  }

  async decide(req: DecisionRequest): Promise<LlmCallResult<DecisionResponse>> {
    const content = toBlocks(req.content);
    if (req.correction) content.push({ type: 'text', text: req.correction });
    const message = await this.client.beta.messages.create({
      model: this.models.agent,
      max_tokens: 8000,
      betas: [FALLBACK_BETA],
      fallbacks: 'default',
      output_config: { effort: this.models.effort },
      system: [{ type: 'text', text: req.systemPrompt, cache_control: { type: 'ephemeral' } }],
      tools: [TAKE_ACTION_TOOL as unknown as BetaTool],
      tool_choice: { type: 'auto', disable_parallel_tool_use: true },
      messages: [{ role: 'user', content }],
    });
    const toolUse = message.content.find((b) => b.type === 'tool_use' && b.name === TAKE_ACTION_TOOL_NAME);
    return this.result(message, this.models.agent, {
      toolInput: toolUse && toolUse.type === 'tool_use' ? toolUse.input : null,
      text: textOf(message),
      stopReason: message.stop_reason ?? null,
      refused: message.stop_reason === 'refusal',
    });
  }

  async json(req: JsonRequest): Promise<LlmCallResult<unknown>> {
    const message = await this.client.beta.messages.create({
      model: this.models.fast,
      max_tokens: req.maxTokens,
      betas: [FALLBACK_BETA],
      fallbacks: 'default',
      output_config: { format: { type: 'json_schema', schema: req.schema } },
      system: req.system,
      messages: [{ role: 'user', content: req.prompt }],
    });
    if (message.stop_reason === 'refusal') throw new LlmRefusalError(req.purpose);
    const text = textOf(message);
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      throw new Error(`The ${req.purpose} response was not valid JSON (stop reason: ${message.stop_reason}).`);
    }
    return this.result(message, this.models.fast, parsed);
  }

  async text(req: TextRequest): Promise<LlmCallResult<string>> {
    const message = await this.client.beta.messages.create({
      model: this.models.report,
      max_tokens: req.maxTokens,
      betas: [FALLBACK_BETA],
      fallbacks: 'default',
      output_config: { effort: 'low' },
      system: req.system,
      messages: [{ role: 'user', content: req.prompt }],
    });
    if (message.stop_reason === 'refusal') throw new LlmRefusalError(req.purpose);
    return this.result(message, this.models.report, textOf(message));
  }
}
