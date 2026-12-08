// FrictionLens GitHub Action: start a batch, wait for it, write a job summary, and fail on new
// problems at or above FL_FAIL_ON (default CRITICAL). Needs Node 18+ (fetch), which GitHub-hosted
// runners have. No dependencies.
import { appendFileSync } from 'node:fs';

const SEVERITIES = ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW'];
const POLL_SECONDS = 15;

function input(name, fallback = '') {
  const value = process.env[name];
  return value === undefined || value.trim() === '' ? fallback : value.trim();
}

function list(value) {
  return value
    .split(',')
    .map((v) => v.trim())
    .filter(Boolean);
}

function setOutput(name, value) {
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `${name}=${String(value ?? '').replace(/\r?\n/g, ' ')}\n`);
}

function summary(markdown) {
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${markdown}\n`);
  else console.log(markdown);
}

function fail(message) {
  console.log(`::error title=FrictionLens::${message.replace(/\r?\n/g, ' ')}`);
  process.exitCode = 1;
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const apiKey = input('FL_API_KEY');
const siteId = input('FL_SITE_ID');
const apiUrl = input('FL_API_URL').replace(/\/+$/, '');
const failOn = input('FL_FAIL_ON', 'CRITICAL').toUpperCase();
const timeoutMinutes = Number(input('FL_TIMEOUT_MINUTES', '30'));

async function call(method, path, body) {
  for (let attempt = 1; ; attempt++) {
    let res;
    try {
      res = await fetch(`${apiUrl}/api/v1${path}`, {
        method,
        headers: { authorization: `Bearer ${apiKey}`, accept: 'application/json', ...(body ? { 'content-type': 'application/json' } : {}) },
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(30_000),
      });
    } catch (err) {
      if (attempt >= 5) throw new Error(`Could not reach ${apiUrl}: ${err.message}`);
      await sleep(5_000 * attempt);
      continue;
    }
    if ((res.status === 429 || res.status === 503 || res.status >= 500) && attempt < 5 && method === 'GET') {
      const retryAfter = Number(res.headers.get('retry-after')) || 10 * attempt;
      await sleep(retryAfter * 1000);
      continue;
    }
    const text = await res.text();
    let data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = null;
    }
    if (!res.ok) {
      const message = data?.error?.message ?? (text.slice(0, 300) || res.statusText);
      throw new Error(`${method} ${path} failed with HTTP ${res.status}: ${message}`);
    }
    return data;
  }
}

function severityRow(counts) {
  return SEVERITIES.map((s) => `${counts?.bySeverity?.[s] ?? 0} ${s.toLowerCase()}`).join(', ');
}

async function main() {
  if (!apiKey) return fail('api-key is required. Add your FrictionLens API key as a repository secret.');
  if (!siteId) return fail('site-id is required.');
  if (!/^https?:\/\//.test(apiUrl)) return fail('api-url must be the http(s) base URL of your FrictionLens app.');
  if (failOn !== 'NONE' && !SEVERITIES.includes(failOn)) return fail(`fail-on must be one of ${SEVERITIES.join(', ')} or none.`);

  const body = {};
  const target = input('FL_TARGET_URL');
  const commitSha = input('FL_COMMIT_SHA');
  const journeyIds = list(input('FL_JOURNEY_IDS'));
  const personaIds = list(input('FL_PERSONA_IDS'));
  if (target) body.targetUrlOverride = target;
  if (commitSha) body.commitSha = commitSha;
  if (journeyIds.length) body.journeyIds = journeyIds;
  if (personaIds.length) body.personaIds = personaIds;

  let batch = await call('POST', `/sites/${encodeURIComponent(siteId)}/batches`, body);
  setOutput('batch-id', batch.id);
  console.log(`Started batch ${batch.id} with ${batch.runs.total} runs on ${batch.targetUrl}`);

  const deadline = Date.now() + timeoutMinutes * 60_000;
  let lastLine = '';
  while (!batch.finished) {
    if (Date.now() > deadline) {
      setOutput('status', batch.status);
      return fail(`The batch did not finish within ${timeoutMinutes} minutes (status ${batch.status}). It keeps running; see ${batch.links.dashboard}`);
    }
    await sleep(POLL_SECONDS * 1000);
    batch = await call('GET', `/batches/${batch.id}`);
    const line = `${batch.status}: ${batch.runs.finished}/${batch.runs.total} runs finished`;
    if (line !== lastLine) console.log(line);
    lastLine = line;
  }

  // The report is built right after the batch finishes; give it up to two minutes.
  const reportDeadline = Date.now() + 120_000;
  while (!batch.report && batch.status === 'COMPLETED' && Date.now() < reportDeadline) {
    await sleep(10_000);
    batch = await call('GET', `/batches/${batch.id}`);
  }

  const report = batch.report;
  const newCritical = batch.newFindings?.bySeverity?.CRITICAL ?? 0;
  setOutput('status', batch.status);
  setOutput('report-url', report?.url ?? '');
  setOutput('health-score', report ? Math.round(report.healthScore) : '');
  setOutput('new-critical', newCritical);

  const lines = [
    `## FrictionLens: ${batch.site.name}`,
    '',
    `| | |`,
    `|---|---|`,
    `| Status | ${batch.status} |`,
    `| Tested URL | ${batch.targetUrl} |`,
    `| Runs | ${Object.entries(batch.runs.byStatus)
      .map(([status, count]) => `${count} ${status.toLowerCase()}`)
      .join(', ')} |`,
  ];
  if (report) {
    lines.push(`| Health score | ${Math.round(report.healthScore)}/100 |`);
    lines.push(`| Journey success rate | ${Math.round(report.journeySuccessRate * 100)}% |`);
    lines.push(`| Friction score | ${Math.round(report.frictionScore)}/100 (lower is better) |`);
  }
  lines.push(`| New problems | ${batch.newFindings.total} (${severityRow(batch.newFindings)}) |`);
  lines.push(`| Returned problems | ${batch.regressedFindings.total} (${severityRow(batch.regressedFindings)}) |`);
  lines.push('');
  if (report?.executiveSummary) lines.push(`> ${report.executiveSummary.replace(/\n+/g, ' ')}`, '');
  lines.push(report ? `[Open the report](${report.url})` : `[Open the runs](${batch.links.dashboard})`);
  summary(lines.join('\n'));

  if (batch.status !== 'COMPLETED') return fail(`The batch ended as ${batch.status}. See ${batch.links.dashboard}`);
  if (failOn !== 'NONE') {
    const threshold = SEVERITIES.indexOf(failOn);
    const blocking = SEVERITIES.slice(0, threshold + 1).reduce((sum, s) => sum + (batch.newFindings.bySeverity[s] ?? 0) + (batch.regressedFindings.bySeverity[s] ?? 0), 0);
    if (blocking > 0) {
      return fail(`${blocking} new or returned problem${blocking === 1 ? '' : 's'} rated ${failOn.toLowerCase()} or worse. ${report ? report.url : batch.links.dashboard}`);
    }
  }
  console.log('No new blocking problems.');
}

main().catch((err) => fail(err.message));
