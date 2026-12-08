// Section 5.7: after a run, FAST_MODEL merges the persona's findings that describe the same
// problem and applies the severity rubric. Automatic findings are deduplicated by rule instead.
import { FINDING_CATEGORIES, MergedFindingsSchema, SEVERITIES, truncate, type TokenUsage } from '@fl/shared';
import { titleTokens, jaccard } from '@fl/shared/server';
import type { LlmProvider } from './llm/types';
import type { RawFinding } from './types';

const MERGE_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    findings: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        properties: {
          sourceIds: { type: 'array', items: { type: 'string' } },
          title: { type: 'string' },
          description: { type: 'string' },
          category: { type: 'string', enum: [...FINDING_CATEGORIES] },
          severity: { type: 'string', enum: [...SEVERITIES] },
          suggestedFix: { type: 'string' },
        },
        required: ['sourceIds', 'title', 'description', 'category', 'severity', 'suggestedFix'],
      },
    },
  },
  required: ['findings'],
};

const SYSTEM = `You review usability findings that one AI test persona reported while trying to complete a goal on a website.
Merge findings that describe the same underlying problem into one. Keep findings about different problems separate.
For each resulting finding, write a clear title that names the exact element or text, a short description, the best category, and a concrete suggested fix.
Severity rubric: CRITICAL = blocks the goal; HIGH = likely causes abandonment; MEDIUM = slows down or confuses; LOW = polish.
Every source id must appear in exactly one resulting finding. Do not invent problems that are not in the input.`;

/** Fallback merge without the model: same category and near-identical titles. */
export function exactDedupe(findings: RawFinding[]): RawFinding[] {
  const out: RawFinding[] = [];
  for (const f of findings) {
    const tokens = titleTokens(f.title);
    const dup = out.find((o) => o.category === f.category && jaccard(titleTokens(o.title), tokens) >= 0.8);
    if (dup) dup.mergedFrom = [...(dup.mergedFrom ?? [dup.localId]), f.localId];
    else out.push({ ...f });
  }
  return out;
}

export interface MergeOutcome {
  findings: RawFinding[];
  usage: TokenUsage | null;
  costUsd: number;
  merged: boolean;
}

export async function mergeAiFindings(llm: LlmProvider, aiFindings: RawFinding[], context: { persona: string; goal: string }): Promise<MergeOutcome> {
  if (aiFindings.length <= 1) return { findings: aiFindings, usage: null, costUsd: 0, merged: false };
  const byId = new Map(aiFindings.map((f) => [f.localId, f]));
  const input = aiFindings.map((f) => ({
    id: f.localId,
    step: f.stepIndex === null ? null : f.stepIndex + 1,
    page: f.pageUrl,
    category: f.category,
    severity: f.severity,
    title: f.title,
    description: truncate(f.description, 600),
    element: f.element ? `${f.element.role} "${f.element.name}"` : null,
    suggestedFix: truncate(f.suggestedFix, 300),
  }));
  try {
    const res = await llm.json({
      purpose: 'merge findings',
      system: SYSTEM,
      prompt: `Persona: ${context.persona}\nGoal: ${context.goal}\n\nFindings (JSON):\n${JSON.stringify(input, null, 1)}`,
      schema: MERGE_SCHEMA,
      maxTokens: 4000,
    });
    const parsed = MergedFindingsSchema.parse(res.value);
    const used = new Set<string>();
    const out: RawFinding[] = [];
    for (const group of parsed.findings) {
      const sources = group.sourceIds.filter((id) => byId.has(id) && !used.has(id));
      if (!sources.length) continue;
      sources.forEach((id) => used.add(id));
      const members = sources.map((id) => byId.get(id)!);
      const first = members.reduce((a, b) => ((a.stepIndex ?? 1e9) <= (b.stepIndex ?? 1e9) ? a : b));
      out.push({
        ...first,
        category: group.category,
        severity: group.severity,
        title: truncate(group.title, 160),
        description: truncate(group.description, 1500),
        suggestedFix: truncate(group.suggestedFix, 1000),
        element: members.find((m) => m.element)?.element ?? null,
        mergedFrom: sources.length > 1 ? sources : undefined,
      });
    }
    for (const f of aiFindings) if (!used.has(f.localId)) out.push(f);
    return { findings: out, usage: res.usage, costUsd: res.costUsd, merged: true };
  } catch {
    return { findings: exactDedupe(aiFindings), usage: null, costUsd: 0, merged: false };
  }
}
