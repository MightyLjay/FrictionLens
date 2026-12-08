import { heroWebp } from '@/lib/hero';

export const dynamic = 'force-dynamic';

export async function GET(): Promise<Response> {
  const body = await heroWebp();
  return new Response(new Uint8Array(body), {
    headers: {
      'Content-Type': 'image/webp',
      'Content-Length': String(body.length),
      'Cache-Control': 'public, max-age=3600',
    },
  });
}
