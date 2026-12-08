// Public white-label logos (shared reports and PDFs show them without a session). Only the
// three raster types the upload accepts are served, never with a sniffable content type.
import { LOGO_CONTENT_TYPES, type LogoExtension } from '@fl/db/services';
import { storage, storageKeys } from '@fl/shared/server';

export const dynamic = 'force-dynamic';

export async function GET(_req: Request, { params }: { params: Promise<{ orgId: string; file: string }> }) {
  const { orgId, file } = await params;
  const match = /^logo\.(png|jpg|webp)$/.exec(file);
  if (!match || !/^[a-z0-9]{10,40}$/i.test(orgId)) return new Response('Not found', { status: 404 });
  const ext = match[1] as LogoExtension;
  const body = await storage().get(storageKeys.logo(orgId, ext));
  if (!body) return new Response('Not found', { status: 404 });
  return new Response(new Uint8Array(body), {
    headers: {
      'content-type': LOGO_CONTENT_TYPES[ext],
      'content-length': String(body.byteLength),
      'cache-control': 'public, max-age=86400',
      'x-content-type-options': 'nosniff',
      'content-security-policy': "default-src 'none'; sandbox",
      'cross-origin-resource-policy': 'same-origin',
    },
  });
}
