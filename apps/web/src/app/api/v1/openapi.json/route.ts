// GET /api/v1/openapi.json: the API description (no key needed).
import { appUrl } from '@fl/shared/server';
import { openApiDocument } from '@/lib/openapi';

export const dynamic = 'force-dynamic';

export function GET() {
  return Response.json(openApiDocument(appUrl()), {
    headers: { 'cache-control': 'public, max-age=300', 'access-control-allow-origin': '*' },
  });
}
