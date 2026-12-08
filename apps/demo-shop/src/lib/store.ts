// Cart, shipping details and the signed-in shopper live in cookies, so the store needs no database.
import { cookies } from 'next/headers';
import { findAccount, type Account } from './accounts';
import { productBySlug, type Product } from './catalog';
import { flawOn } from './flags';

export const CART_COOKIE = 'pc_cart';
export const SHIPPING_COOKIE = 'pc_ship';
export const USER_COOKIE = 'pc_user';

export const COOKIE_OPTIONS = { httpOnly: true, sameSite: 'lax' as const, path: '/', maxAge: 60 * 60 * 24 * 7 };

export const MAX_QTY = 9;
export const HANDLING_FEE = 799;
export const STANDARD_SHIPPING = 600;
export const EXPRESS_SHIPPING = 1400;
export const FREE_SHIPPING_FROM = 7500;

export const COUNTRIES = ['United States', 'Canada', 'United Kingdom', 'Ireland', 'Germany', 'India', 'Japan', 'Australia'] as const;

export interface RawLine {
  slug: string;
  qty: number;
}

export interface CartLine {
  product: Product;
  qty: number;
  lineTotal: number;
}

export interface ShippingInfo {
  fullName: string;
  email: string;
  address: string;
  city: string;
  postalCode: string;
  country: string;
  method: 'standard' | 'express';
}

export interface Totals {
  subtotal: number;
  shipping: number;
  handling: number;
  total: number;
}

export function clampQty(value: number): number {
  if (!Number.isFinite(value)) return 1;
  return Math.max(0, Math.min(MAX_QTY, Math.round(value)));
}

/** Cookie format: "slug:qty|slug:qty". */
export function parseCart(value: string | undefined): RawLine[] {
  if (!value) return [];
  const out: RawLine[] = [];
  for (const part of value.split('|')) {
    const [slug, qty] = part.split(':');
    const n = clampQty(Number(qty));
    if (slug && productBySlug(slug) && n > 0 && !out.some((l) => l.slug === slug)) out.push({ slug, qty: n });
  }
  return out;
}

export function serializeCart(lines: RawLine[]): string {
  return lines
    .filter((l) => l.qty > 0)
    .map((l) => `${l.slug}:${l.qty}`)
    .join('|');
}

export function encodeJson(value: unknown): string {
  return Buffer.from(JSON.stringify(value), 'utf8').toString('base64url');
}

export function decodeJson<T>(value: string | undefined): T | null {
  if (!value) return null;
  try {
    return JSON.parse(Buffer.from(value, 'base64url').toString('utf8')) as T;
  } catch {
    return null;
  }
}

export async function readRawCart(): Promise<RawLine[]> {
  const jar = await cookies();
  return parseCart(jar.get(CART_COOKIE)?.value);
}

export async function readCart(): Promise<CartLine[]> {
  const raw = await readRawCart();
  return raw.flatMap((l) => {
    const product = productBySlug(l.slug);
    return product ? [{ product, qty: l.qty, lineTotal: product.price * l.qty }] : [];
  });
}

export function cartCount(lines: { qty: number }[]): number {
  return lines.reduce((n, l) => n + l.qty, 0);
}

export async function readShipping(): Promise<ShippingInfo | null> {
  const jar = await cookies();
  const info = decodeJson<ShippingInfo>(jar.get(SHIPPING_COOKIE)?.value);
  if (!info || typeof info.fullName !== 'string' || typeof info.email !== 'string') return null;
  return { ...info, method: info.method === 'express' ? 'express' : 'standard' };
}

export async function readUser(): Promise<Account | null> {
  const jar = await cookies();
  const email = jar.get(USER_COOKIE)?.value;
  return email ? (findAccount(decodeURIComponent(email)) ?? null) : null;
}

export function shippingCost(subtotal: number, method: ShippingInfo['method'] | null): number {
  if (method === 'express') return EXPRESS_SHIPPING;
  return subtotal >= FREE_SHIPPING_FROM ? 0 : STANDARD_SHIPPING;
}

/**
 * Order totals. The handling fee is only added from the review step on, and only while
 * flaw 1 is switched on: shoppers never see it in the cart or on the shipping step.
 */
export function computeTotals(lines: CartLine[], method: ShippingInfo['method'] | null, stage: 'cart' | 'shipping' | 'review'): Totals {
  const subtotal = lines.reduce((sum, l) => sum + l.lineTotal, 0);
  const shipping = stage === 'cart' ? 0 : shippingCost(subtotal, method);
  const handling = stage === 'review' && flawOn('hiddenFee') && subtotal > 0 ? HANDLING_FEE : 0;
  return { subtotal, shipping, handling, total: subtotal + shipping + handling };
}
