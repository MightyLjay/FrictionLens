// The take_action tool (section 5.4). Strict mode guarantees the arguments match this schema;
// numeric and length limits are checked afterwards with Zod (AgentDecisionSchema).
import { AGENT_ACTION_TYPES, ALLOWED_KEYS, FEELINGS, FINDING_CATEGORIES, SEVERITIES } from '@fl/shared';

export const TAKE_ACTION_TOOL_NAME = 'take_action';

export const TAKE_ACTION_INPUT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    observation: { type: 'string', description: 'One sentence: what you notice on the screen right now.' },
    thought: {
      type: 'string',
      description: "Think aloud in first person, in this persona's voice, in 1-3 short sentences.",
    },
    feeling: { type: 'string', enum: [...FEELINGS] },
    confusion: { type: 'integer', description: 'Your confusion right now, from 0 (perfectly clear) to 10 (completely lost).' },
    action: {
      type: 'object',
      additionalProperties: false,
      properties: {
        type: { type: 'string', enum: [...AGENT_ACTION_TYPES] },
        targetId: {
          type: 'integer',
          description: 'Number of the element from the element list. Required for click, select and (with a mouse) type.',
        },
        text: { type: 'string', description: 'Only for type and select: the text to type or the option to choose.' },
        key: { type: 'string', enum: [...ALLOWED_KEYS], description: 'Only for press_key.' },
        direction: { type: 'string', enum: ['up', 'down'], description: 'Only for scroll.' },
        reason: { type: 'string', description: 'Why you are taking this action.' },
      },
      required: ['type', 'reason'],
    },
    findings: {
      type: 'array',
      description:
        'Problems that would make this persona hesitate, distrust the site or give up. Empty when there are none. Do not repeat a finding you already reported.',
      items: {
        type: 'object',
        additionalProperties: false,
        properties: {
          category: { type: 'string', enum: [...FINDING_CATEGORIES] },
          severity: {
            type: 'string',
            enum: [...SEVERITIES],
            description: 'CRITICAL blocks the goal; HIGH likely causes abandonment; MEDIUM slows or confuses; LOW is polish.',
          },
          title: { type: 'string', description: 'Short title naming the exact element or text.' },
          description: { type: 'string', description: 'What happened and why it is a problem for this persona.' },
          elementId: { type: 'integer', description: 'Element number this finding is about, if any.' },
          suggestedFix: { type: 'string', description: 'A concrete fix.' },
        },
        required: ['category', 'severity', 'title', 'description', 'suggestedFix'],
      },
    },
  },
  required: ['observation', 'thought', 'feeling', 'confusion', 'action', 'findings'],
} as const;

export const TAKE_ACTION_TOOL = {
  name: TAKE_ACTION_TOOL_NAME,
  description:
    'Report what you see, think and feel as the persona, then choose exactly one next action on the website. Call this tool on every turn.',
  strict: true,
  input_schema: TAKE_ACTION_INPUT_SCHEMA,
};
