// Public API of the agent package: the engine, the LLM providers and the helpers the worker,
// the CLI and the tests use.
export { runAgent, frictionCost, summarizeAction, isInfrastructureError, isNotConfiguredError, type EngineDeps } from './engine';
export * from './types';
export * from './llm';
export { TAKE_ACTION_TOOL, TAKE_ACTION_TOOL_NAME, TAKE_ACTION_INPUT_SCHEMA } from './tool';
export { buildSystemPrompt, buildStepMessage, describeElement, PERSONA_PROMPT_TEMPLATE, type HistoryLine } from './prompt';
export {
  buildIdentityBundle,
  createTestIdentity,
  fillSecrets,
  containsSecretPlaceholder,
  type IdentityBundle,
  type TestIdentity,
  type SecretValues,
} from './identity';
export { mergeAiFindings, exactDedupe, type MergeOutcome } from './merge';
export {
  createCheckState,
  parseCostLines,
  costFindings,
  focusFindings,
  networkFindings,
  blockedFinding,
  pageKey,
  type CheckState,
  type CostLine,
} from './checks';
export { getBrowser, closeBrowser, browserAvailable, BrowserSession, type SessionEvents } from './browser/session';
export { captureScreenshot, type Screenshot } from './browser/screenshot';
export { isPaymentElement, elementLabel } from './browser/executor';
export { demoShopPolicy } from './policy/demo-shop';
