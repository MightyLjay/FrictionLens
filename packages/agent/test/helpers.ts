// Builds engine configs from the built-in personas and journey templates, and an in-memory sink.
import os from 'node:os';
import path from 'node:path';
import { builtInPersona, journeyTemplate } from '@fl/shared';
import type { EngineSink, RunConfig, StepRecord } from '../src/types';

export function runConfig(opts: { baseUrl: string; persona: string; journey: string; runId: string }): RunConfig {
  const persona = builtInPersona(opts.persona);
  const journey = journeyTemplate(opts.journey);
  if (!persona || !journey) throw new Error(`Unknown persona ${opts.persona} or journey ${opts.journey}`);
  return {
    runId: opts.runId,
    persona: {
      slug: persona.slug,
      name: persona.name,
      age: persona.age,
      summary: persona.summary,
      techConfidence: persona.techConfidence,
      patience: persona.patience,
      deviceProfile: persona.deviceProfile,
      network: persona.network,
      cpuSlowdown: persona.cpuSlowdown,
      locale: persona.locale,
      timezone: persona.timezone,
      zoomPercent: persona.zoomPercent,
      inputMode: persona.inputMode,
      traits: persona.traits,
    },
    journey: {
      templateKey: journey.key,
      name: journey.name,
      goal: journey.goal,
      startPath: journey.startPath,
      successCriteria: journey.successCriteria,
      stopBeforePayment: journey.stopBeforePayment,
      maxSteps: journey.maxSteps,
      needsCredentials: !!journey.needsCredentials,
    },
    site: {
      baseUrl: opts.baseUrl,
      verifiedUrl: opts.baseUrl,
      siteType: 'ECOMMERCE',
      environment: 'STAGING',
      verifiedWildcard: null,
      allowedDomains: [],
      country: 'US',
      currency: 'USD',
      allowlistToken: 'flt_test_token',
    },
    credentials: [],
    limits: { maxCostUsd: 0.75, maxMinutes: 5 },
    recordVideo: false,
    recordTrace: false,
    workDir: path.join(os.tmpdir(), 'frictionlens-agent-tests', opts.runId),
    testEmailDomain: 'testers.frictionlens.app',
    allowPrivateTargets: true,
  };
}

export class MemorySink implements EngineSink {
  started = false;
  readonly steps: StepRecord[] = [];
  readonly screenshots: Buffer[] = [];
  async runStarted(): Promise<void> {
    this.started = true;
  }
  async stepRecorded(step: StepRecord, jpeg: Buffer): Promise<void> {
    this.steps.push(step);
    this.screenshots.push(jpeg);
  }
  async isCanceled(): Promise<boolean> {
    return false;
  }
}
