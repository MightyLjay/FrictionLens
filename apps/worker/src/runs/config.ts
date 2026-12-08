// Builds the engine's RunConfig from database rows.
import os from 'node:os';
import path from 'node:path';
import type { EngineCredential, RunConfig } from '@fl/agent';
import { asDeviceProfile, asSuccessCriteria, prisma, type Prisma } from '@fl/db';
import { journeyTemplate } from '@fl/shared';
import { createLogger, decryptSecret, env } from '@fl/shared/server';

const log = createLogger('worker.config');

export const RUN_INCLUDE = {
  site: true,
  persona: true,
  journey: true,
  batch: true,
  organization: true,
} as const satisfies Prisma.RunInclude;

export type RunWithRelations = Prisma.RunGetPayload<{ include: typeof RUN_INCLUDE }>;

export function loadRun(runId: string): Promise<RunWithRelations | null> {
  return prisma.run.findUnique({ where: { id: runId }, include: RUN_INCLUDE });
}

/** Decrypts the site's saved test credentials. One that cannot be decrypted is skipped with a warning. */
export async function loadCredentials(siteId: string, organizationId: string): Promise<EngineCredential[]> {
  const rows = await prisma.siteCredential.findMany({ where: { siteId, organizationId }, orderBy: { createdAt: 'asc' } });
  const out: EngineCredential[] = [];
  for (const row of rows) {
    try {
      out.push({ label: row.label, kind: row.kind, username: row.username, password: decryptSecret(row.encryptedPassword) });
    } catch (err) {
      log.warn({ credentialId: row.id, err: (err as Error).message }, 'could not decrypt a saved credential; was ENCRYPTION_KEY changed?');
    }
  }
  return out;
}

export function runWorkDir(runId: string): string {
  return path.join(os.tmpdir(), 'frictionlens-runs', runId);
}

export function buildRunConfig(run: RunWithRelations, credentials: EngineCredential[]): RunConfig {
  const e = env();
  const template = run.journey.templateKey ? journeyTemplate(run.journey.templateKey) : undefined;
  return {
    runId: run.id,
    persona: {
      slug: run.persona.slug,
      name: run.persona.name,
      age: run.persona.age,
      summary: run.persona.summary,
      techConfidence: run.persona.techConfidence,
      patience: run.persona.patience,
      deviceProfile: asDeviceProfile(run.persona.deviceProfile),
      network: run.persona.network,
      cpuSlowdown: run.persona.cpuSlowdown,
      locale: run.persona.locale,
      timezone: run.persona.timezone,
      zoomPercent: run.persona.zoomPercent,
      inputMode: run.persona.inputMode,
      traits: run.persona.traits,
    },
    journey: {
      templateKey: run.journey.templateKey,
      name: run.journey.name,
      goal: run.journey.goal,
      startPath: run.journey.startPath,
      successCriteria: asSuccessCriteria(run.journey.successCriteria),
      stopBeforePayment: run.journey.stopBeforePayment,
      maxSteps: run.journey.maxSteps,
      needsCredentials: !!template?.needsCredentials,
    },
    site: {
      baseUrl: run.batch.targetUrlOverride ?? run.site.baseUrl,
      verifiedUrl: run.site.baseUrl,
      siteType: run.site.siteType,
      environment: run.site.environment,
      verifiedWildcard: run.site.verifiedWildcard,
      allowedDomains: run.site.allowedDomains,
      country: run.site.country,
      currency: run.site.currency,
      allowlistToken: run.organization.allowlistToken,
    },
    credentials,
    limits: { maxCostUsd: e.MAX_RUN_COST_USD, maxMinutes: e.MAX_RUN_MINUTES },
    recordVideo: true,
    recordTrace: true,
    workDir: runWorkDir(run.id),
    testEmailDomain: e.TEST_EMAIL_DOMAIN,
    allowPrivateTargets: e.ALLOW_PRIVATE_TARGETS,
  };
}
