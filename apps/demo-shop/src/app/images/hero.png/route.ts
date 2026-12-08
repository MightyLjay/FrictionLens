import { heroPng } from '@/lib/hero';

export const dynamic = 'force-dynamic';

export async function GET(): Promise<Response> {
  const body = await heroPng();
  return new Response(new Uint8Array(body), {
    headers: {
      'Content-Type': 'image/png',
      'Content-Length': String(body.length),
      'Cache-Control': 'public, max-age=3600',
    },
  });
}
