// Types shared by the engine, the LLM providers and the sinks that persist results.
import type {
  AgentAction,
  DeviceProfile,
  Feeling,
  FindingCategory,
  InputMode,
  NetworkProfile,
  Severity,
  SiteEnvironment,
  SiteType,
  SuccessCriteria,
} from '@fl/shared';

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** One interactive element as listed to the model. `id` is the data-fl-id label for this step. */
export interface ElementInfo {
  id: number;
  role: string;
  name: string;
  text: string;
  tag: string;
  inputType: string | null;
  value: string | null;
  disabled: boolean;
  checked: boolean | null;
  required: boolean;
  bbox: Box;
  inView: boolean;
  /** "above" / "below" when not in view. */
  position: 'in-view' | 'above' | 'below' | 'left' | 'right';
  href: string | null;
  /** Inside header/nav/footer (site-wide chrome). */
  inChrome: boolean;
  autocomplete: string | null;
  placeholder: string | null;
}

export interface EnginePersona {
  slug: string;
  name: string;
  age: number;
  summary: string;
  techConfidence: number;
  patience: number;
  deviceProfile: DeviceProfile;
  network: NetworkProfile;
  cpuSlowdown: number;
  locale: string;
  timezone: string;
  zoomPercent: number;
  inputMode: InputMode;
  traits: string[];
}

export interface EngineJourney {
  templateKey: string | null;
  name: string;
  goal: string;
  startPath: string;
  successCriteria: SuccessCriteria;
  stopBeforePayment: boolean;
  maxSteps: number;
  needsCredentials: boolean;
}

export interface EngineSite {
  /** Origin (and optional base path) the run starts from: the site URL or the batch's targetUrlOverride. */
  baseUrl: string;
  /** The verified site URL (navigation scope). */
  verifiedUrl: string;
  siteType: SiteType;
  environment: SiteEnvironment;
  verifiedWildcard: string | null;
  allowedDomains: string[];
  country: string;
  currency: string;
  /** Sent as X-FrictionLens-Token to the site's own host only. */
  allowlistToken: string | null;
}

export interface EngineCredential {
  label: string;
  kind: 'ACCOUNT' | 'TEST_CARD';
  username: string;
  password: string;
}

export interface RunConfig {
  runId: string;
  persona: EnginePersona;
  journey: EngineJourney;
  site: EngineSite;
  credentials: EngineCredential[];
  limits: { maxCostUsd: number; maxMinutes: number };
  recordVideo: boolean;
  recordTrace: boolean;
  /** Folder for the video and trace files of this run. */
  workDir: string;
  testEmailDomain: string;
  allowPrivateTargets: boolean;
}

export interface FailedRequest {
  url: string;
  status: number;
  method: string;
  resourceType: string;
}

export interface FindingEvidence {
  quote?: string;
  selector?: string;
  html?: string;
  requestUrl?: string;
  status?: number;
  message?: string;
  metrics?: Record<string, number>;
  nodes?: { selector: string; html: string }[];
  helpUrl?: string;
  amounts?: { label: string; amount: number }[];
  stepIndex?: number;
  personaSlug?: string;
  /** Viewport box of the offending element on the step screenshot, when it could be located. */
  box?: { x: number; y: number; width: number; height: number };
  viewport?: { width: number; height: number };
}

/** A finding as produced during one run, before cross-run deduplication. */
export interface RawFinding {
  localId: string;
  source: 'AI' | 'AUTOMATIC';
  category: FindingCategory;
  severity: Severity;
  title: string;
  description: string;
  suggestedFix: string;
  pageUrl: string;
  stepIndex: number | null;
  ruleId?: string;
  target?: string;
  siteWide?: boolean;
  element?: { role: string; name: string } | null;
  evidence: FindingEvidence;
  /** localIds merged into this one by the post-run merge. */
  mergedFrom?: string[];
}

export interface StepTimings {
  settle: number;
  checks: number;
  llm: number;
  action: number;
  total: number;
}

export interface StepRecord {
  index: number;
  url: string;
  pageTitle: string;
  observation: string;
  thought: string;
  feeling: Feeling;
  confusion: number;
  action: AgentAction;
  actionResult: 'OK' | 'FAILED' | 'NO_EFFECT';
  actionError: string | null;
  consoleErrors: string[];
  failedRequests: FailedRequest[];
  timingsMs: StepTimings;
  tokensIn: number;
  tokensOut: number;
  costUsd: number;
  targetBox: Box | null;
  targetLabel: string | null;
  viewport: { width: number; height: number };
  /** True for engine-written steps (success rule matched, blocked page) without a persona thought. */
  system: boolean;
}

export type RunStatusResult = 'COMPLETED' | 'ABANDONED' | 'BLOCKED' | 'ERROR' | 'CANCELED';

export interface RunResult {
  status: RunStatusResult;
  outcomeReason: string;
  errorMessage: string | null;
  steps: StepRecord[];
  findings: RawFinding[];
  pagesVisited: string[];
  durationMs: number;
  tokensIn: number;
  tokensOut: number;
  costUsd: number;
  avgConfusion: number | null;
  maxConfusion: number | null;
  videoPath: string | null;
  tracePath: string | null;
  /** True when the failure was in our infrastructure (browser crash, provider outage) rather than the site. */
  infrastructureError: boolean;
}

/** Where the engine writes progress while a run is in flight (the worker writes to the database). */
export interface EngineSink {
  runStarted(info: { startedAt: Date }): Promise<void>;
  stepRecorded(step: StepRecord, screenshotJpeg: Buffer): Promise<void>;
  /** Polled between steps; return true to stop the run as CANCELED. */
  isCanceled(): Promise<boolean>;
}
