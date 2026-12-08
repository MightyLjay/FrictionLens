// The OpenAPI 3.1 description of /api/v1, served at /api/v1/openapi.json and rendered at /docs/api.
import {
  BATCH_STATUSES,
  BATCH_TRIGGERS,
  FINDING_CATEGORIES,
  FINDING_SOURCES,
  FINDING_STATUSES,
  RUN_STATUSES,
  SEVERITIES,
  WEBHOOK_EVENTS,
} from '@fl/shared';

const errorResponse = (description: string) => ({
  description,
  content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } },
});

const severityCounts = {
  type: 'object',
  required: ['total', 'bySeverity'],
  properties: {
    total: { type: 'integer' },
    bySeverity: {
      type: 'object',
      properties: Object.fromEntries(SEVERITIES.map((s) => [s, { type: 'integer' }])),
    },
  },
};

export const EXAMPLE_BATCH = {
  id: 'cmbatch0000000000000000001',
  siteId: 'cmsite00000000000000000001',
  site: { id: 'cmsite00000000000000000001', name: 'Pinecrest Supply Co.', url: 'https://shop.example.com' },
  status: 'COMPLETED',
  finished: true,
  triggeredBy: 'API',
  commitSha: 'a1b2c3d',
  targetUrl: 'https://pr-42.preview.example.com',
  createdAt: '2026-12-08T10:00:00.000Z',
  startedAt: '2026-12-08T10:00:04.000Z',
  finishedAt: '2026-12-08T10:06:31.000Z',
  runs: { total: 8, finished: 8, byStatus: { COMPLETED: 6, ABANDONED: 2 } },
  newFindings: { total: 3, bySeverity: { CRITICAL: 0, HIGH: 2, MEDIUM: 1, LOW: 0 } },
  regressedFindings: { total: 0, bySeverity: { CRITICAL: 0, HIGH: 0, MEDIUM: 0, LOW: 0 } },
  report: {
    id: 'cmreport000000000000000001',
    url: 'https://app.frictionlens.app/app/reports/cmreport000000000000000001',
    shareUrl: 'https://app.frictionlens.app/r/3q2-example-share-token',
    healthScore: 71.5,
    frictionScore: 28.4,
    journeySuccessRate: 0.75,
    estimatedMonthlyRevenueAtRisk: null,
    executiveSummary: 'Two of eight testers gave up at checkout when a handling fee appeared on the last step.',
    createdAt: '2026-12-08T10:06:50.000Z',
  },
  links: {
    self: 'https://app.frictionlens.app/api/v1/batches/cmbatch0000000000000000001',
    dashboard: 'https://app.frictionlens.app/app/sites/cmsite00000000000000000001/runs',
  },
};

export const EXAMPLE_FINDING = {
  id: 'cmfinding00000000000000001',
  siteId: 'cmsite00000000000000000001',
  title: 'A $7.99 handling fee appears only on the final review step',
  description: 'The fee is not shown in the cart or at shipping, so the total jumps at the last moment.',
  category: 'UNEXPECTED_COST',
  severity: 'HIGH',
  source: 'AI',
  status: 'OPEN',
  regressed: false,
  pageUrl: 'https://shop.example.com/checkout/review',
  personasAffected: ['Margaret', 'Jordan'],
  occurrences: 2,
  suggestedFix: 'Show every fee in the cart summary, before checkout starts.',
  firstSeenAt: '2026-12-08T10:03:12.000Z',
  lastSeenAt: '2026-12-08T10:05:40.000Z',
  resolvedAt: null,
  url: 'https://app.frictionlens.app/app/findings/cmfinding00000000000000001',
};

export function openApiDocument(serverUrl: string) {
  return {
    openapi: '3.1.0',
    info: {
      title: 'FrictionLens API',
      version: '1.0.0',
      description:
        'Start AI usability test batches from CI, read their results and triage findings. Authenticate with an organization API key (Settings → API keys) sent as `Authorization: Bearer fl_...`. Each key may make 60 requests per minute; responses carry X-RateLimit-Limit, X-RateLimit-Remaining and X-RateLimit-Reset headers. Available on the Growth and Agency plans.',
    },
    servers: [{ url: `${serverUrl.replace(/\/+$/, '')}/api/v1` }],
    security: [{ bearerAuth: [] }],
    paths: {
      '/sites/{siteId}/batches': {
        post: {
          operationId: 'createBatch',
          summary: 'Start a batch',
          description:
            'Queues one run per persona × journey pair. Without journeyIds and personaIds, the site’s enabled on-deploy schedule decides (otherwise every journey of the site with the four default personas). The site must be verified and the runs must fit in the plan’s monthly limit.',
          parameters: [{ $ref: '#/components/parameters/siteId' }],
          requestBody: {
            required: false,
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/CreateBatch' },
                example: { targetUrlOverride: 'https://pr-42.preview.example.com', commitSha: 'a1b2c3d' },
              },
            },
          },
          responses: {
            '201': { description: 'The batch was queued.', content: { 'application/json': { schema: { $ref: '#/components/schemas/Batch' }, example: { ...EXAMPLE_BATCH, status: 'QUEUED', finished: false, report: null } } } },
            '400': errorResponse('Invalid body, unknown journey or persona, or a target URL outside the verified domain.'),
            '401': errorResponse('Missing or invalid API key.'),
            '402': errorResponse('Not enough runs left this month.'),
            '403': errorResponse('The site is not verified, a persona is not in the plan, or the plan has no API access.'),
            '404': errorResponse('Site not found.'),
            '429': errorResponse('Rate limit exceeded.'),
            '503': errorResponse('The job queue is unreachable.'),
          },
        },
      },
      '/batches/{batchId}': {
        get: {
          operationId: 'getBatch',
          summary: 'Get a batch',
          description: 'Status, run counts, new and regressed findings, and the report (null until it is built, shortly after the batch finishes). Poll every 10–30 seconds.',
          parameters: [{ name: 'batchId', in: 'path', required: true, schema: { type: 'string' } }],
          responses: {
            '200': { description: 'The batch.', content: { 'application/json': { schema: { $ref: '#/components/schemas/Batch' }, example: EXAMPLE_BATCH } } },
            '401': errorResponse('Missing or invalid API key.'),
            '404': errorResponse('Batch not found.'),
            '429': errorResponse('Rate limit exceeded.'),
          },
        },
      },
      '/sites/{siteId}/findings': {
        get: {
          operationId: 'listFindings',
          summary: 'List findings',
          description: 'Most recently seen first. Use nextCursor to fetch the next page.',
          parameters: [
            { $ref: '#/components/parameters/siteId' },
            { name: 'status', in: 'query', schema: { type: 'string', enum: [...FINDING_STATUSES] } },
            { name: 'severity', in: 'query', schema: { type: 'string', enum: [...SEVERITIES] } },
            { name: 'category', in: 'query', schema: { type: 'string', enum: [...FINDING_CATEGORIES] } },
            { name: 'persona', in: 'query', description: 'Persona name, e.g. Margaret.', schema: { type: 'string' } },
            { name: 'page', in: 'query', description: 'Matches part of the page URL.', schema: { type: 'string' } },
            { name: 'limit', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 200, default: 50 } },
            { name: 'cursor', in: 'query', schema: { type: 'string' } },
          ],
          responses: {
            '200': {
              description: 'A page of findings.',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    required: ['data', 'nextCursor'],
                    properties: { data: { type: 'array', items: { $ref: '#/components/schemas/Finding' } }, nextCursor: { type: ['string', 'null'] } },
                  },
                  example: { data: [EXAMPLE_FINDING], nextCursor: null },
                },
              },
            },
            '400': errorResponse('Invalid filter.'),
            '401': errorResponse('Missing or invalid API key.'),
            '404': errorResponse('Site not found.'),
            '429': errorResponse('Rate limit exceeded.'),
          },
        },
      },
      '/findings/{findingId}': {
        patch: {
          operationId: 'updateFinding',
          summary: 'Change a finding’s status',
          description: 'Resolving clears the regressed flag. If a resolved finding is seen again it reopens as regressed; ignored findings stay ignored.',
          parameters: [{ name: 'findingId', in: 'path', required: true, schema: { type: 'string' } }],
          requestBody: {
            required: true,
            content: { 'application/json': { schema: { $ref: '#/components/schemas/UpdateFinding' }, example: { status: 'RESOLVED' } } },
          },
          responses: {
            '200': { description: 'The updated finding.', content: { 'application/json': { schema: { $ref: '#/components/schemas/Finding' }, example: { ...EXAMPLE_FINDING, status: 'RESOLVED' } } } },
            '400': errorResponse('Invalid status.'),
            '401': errorResponse('Missing or invalid API key.'),
            '404': errorResponse('Finding not found.'),
            '429': errorResponse('Rate limit exceeded.'),
          },
        },
      },
    },
    webhooks: Object.fromEntries(
      WEBHOOK_EVENTS.map((event) => [
        event,
        {
          post: {
            summary: event,
            description:
              'Sent to every enabled webhook subscribed to this event. Verify X-FrictionLens-Signature (t=<unix>,v1=<hex HMAC-SHA256 of `${t}.${body}` with the signing secret>). Failed deliveries are retried 3 times with exponential backoff.',
            parameters: [
              { name: 'X-FrictionLens-Signature', in: 'header', required: true, schema: { type: 'string' } },
              { name: 'X-FrictionLens-Event', in: 'header', required: true, schema: { type: 'string', enum: [event] } },
              { name: 'X-FrictionLens-Delivery', in: 'header', required: true, schema: { type: 'string' } },
            ],
            requestBody: {
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    required: ['event', 'createdAt', 'data'],
                    properties: { event: { type: 'string', enum: [event] }, createdAt: { type: 'string', format: 'date-time' }, data: { type: 'object' } },
                  },
                },
              },
            },
            responses: { '2XX': { description: 'Any 2xx response marks the delivery as successful.' } },
          },
        },
      ]),
    ),
    components: {
      securitySchemes: {
        bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'fl_ API key' },
      },
      parameters: {
        siteId: { name: 'siteId', in: 'path', required: true, schema: { type: 'string' } },
      },
      schemas: {
        Error: {
          type: 'object',
          required: ['error'],
          properties: {
            error: {
              type: 'object',
              required: ['code', 'message'],
              properties: { code: { type: 'string' }, message: { type: 'string' }, details: {} },
            },
          },
        },
        CreateBatch: {
          type: 'object',
          properties: {
            journeyIds: { type: 'array', items: { type: 'string' }, maxItems: 20 },
            personaIds: { type: 'array', items: { type: 'string' }, maxItems: 20 },
            targetUrlOverride: {
              type: 'string',
              format: 'uri',
              description: 'Test this URL (for example a preview deploy) instead of the site URL. Must be on the verified domain or match its verified wildcard.',
            },
            commitSha: { type: 'string', pattern: '^[0-9a-zA-Z._-]{4,64}$' },
          },
        },
        UpdateFinding: {
          type: 'object',
          required: ['status'],
          properties: { status: { type: 'string', enum: [...FINDING_STATUSES] } },
        },
        Batch: {
          type: 'object',
          properties: {
            id: { type: 'string' },
            siteId: { type: 'string' },
            site: { type: 'object', properties: { id: { type: 'string' }, name: { type: 'string' }, url: { type: 'string' } } },
            status: { type: 'string', enum: [...BATCH_STATUSES] },
            finished: { type: 'boolean' },
            triggeredBy: { type: 'string', enum: [...BATCH_TRIGGERS] },
            commitSha: { type: ['string', 'null'] },
            targetUrl: { type: 'string' },
            createdAt: { type: 'string', format: 'date-time' },
            startedAt: { type: ['string', 'null'], format: 'date-time' },
            finishedAt: { type: ['string', 'null'], format: 'date-time' },
            runs: {
              type: 'object',
              properties: {
                total: { type: 'integer' },
                finished: { type: 'integer' },
                byStatus: { type: 'object', propertyNames: { enum: [...RUN_STATUSES] }, additionalProperties: { type: 'integer' } },
              },
            },
            newFindings: severityCounts,
            regressedFindings: severityCounts,
            report: {
              type: ['object', 'null'],
              properties: {
                id: { type: 'string' },
                url: { type: 'string' },
                shareUrl: { type: 'string' },
                healthScore: { type: 'number' },
                frictionScore: { type: 'number' },
                journeySuccessRate: { type: 'number' },
                estimatedMonthlyRevenueAtRisk: { type: ['number', 'null'] },
                executiveSummary: { type: ['string', 'null'] },
                createdAt: { type: 'string', format: 'date-time' },
              },
            },
            links: { type: 'object', properties: { self: { type: 'string' }, dashboard: { type: 'string' } } },
          },
        },
        Finding: {
          type: 'object',
          properties: {
            id: { type: 'string' },
            siteId: { type: 'string' },
            title: { type: 'string' },
            description: { type: 'string' },
            category: { type: 'string', enum: [...FINDING_CATEGORIES] },
            severity: { type: 'string', enum: [...SEVERITIES] },
            source: { type: 'string', enum: [...FINDING_SOURCES] },
            status: { type: 'string', enum: [...FINDING_STATUSES] },
            regressed: { type: 'boolean' },
            pageUrl: { type: 'string' },
            personasAffected: { type: 'array', items: { type: 'string' } },
            occurrences: { type: 'integer' },
            suggestedFix: { type: 'string' },
            firstSeenAt: { type: 'string', format: 'date-time' },
            lastSeenAt: { type: 'string', format: 'date-time' },
            resolvedAt: { type: ['string', 'null'], format: 'date-time' },
            url: { type: 'string' },
          },
        },
      },
    },
  };
}
