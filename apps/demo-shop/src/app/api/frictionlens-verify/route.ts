// Served at /.well-known/frictionlens.txt (see next.config.ts): the public verification token
// that lets any FrictionLens organization verify and test the demo shop.
export const dynamic = 'force-dynamic';

export function GET(): Response {
  const token = process.env.DEMO_SHOP_VERIFY_TOKEN?.trim() || 'demo-shop-public-token';
  return new Response(`${token}\n`, { headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } });
}
