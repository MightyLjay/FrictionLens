'use server';

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { createAccount, findAccount, passwordProblems, verifyLogin } from './accounts';
import { productBySlug } from './catalog';
import { flawOn } from './flags';
import {
  CART_COOKIE,
  clampQty,
  COOKIE_OPTIONS,
  COUNTRIES,
  encodeJson,
  parseCart,
  serializeCart,
  SHIPPING_COOKIE,
  USER_COOKIE,
  type ShippingInfo,
} from './store';

export interface FormState {
  /** Field-level messages, keyed by field name. */
  errors?: Record<string, string>;
  /** Form-level message shown above the fields. */
  message?: string;
  /** Echo of the submitted values (never passwords or card data). */
  values?: Record<string, string>;
  ok?: boolean;
  /** Signup only: show the password rules (they appear after a failed submit while flaw 4 is on). */
  showRules?: boolean;
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function field(formData: FormData, name: string): string {
  const v = formData.get(name);
  return typeof v === 'string' ? v.trim() : '';
}

export async function addToCart(formData: FormData): Promise<void> {
  const slug = field(formData, 'slug');
  const qty = Math.max(1, clampQty(Number(field(formData, 'qty') || '1')));
  if (!productBySlug(slug)) redirect('/');
  const jar = await cookies();
  const lines = parseCart(jar.get(CART_COOKIE)?.value);
  const existing = lines.find((l) => l.slug === slug);
  if (existing) existing.qty = clampQty(existing.qty + qty);
  else lines.push({ slug, qty });
  jar.set(CART_COOKIE, serializeCart(lines), COOKIE_OPTIONS);
  redirect(`/cart?added=${encodeURIComponent(slug)}`);
}

export async function updateCartLine(formData: FormData): Promise<void> {
  const slug = field(formData, 'slug');
  const remove = field(formData, 'intent') === 'remove';
  const qty = remove ? 0 : clampQty(Number(field(formData, 'qty') || '1'));
  const jar = await cookies();
  const lines = parseCart(jar.get(CART_COOKIE)?.value)
    .map((l) => (l.slug === slug ? { ...l, qty } : l))
    .filter((l) => l.qty > 0);
  jar.set(CART_COOKIE, serializeCart(lines), COOKIE_OPTIONS);
  redirect('/cart');
}

export async function saveShipping(_prev: FormState, formData: FormData): Promise<FormState> {
  const values = {
    fullName: field(formData, 'fullName'),
    email: field(formData, 'email'),
    address: field(formData, 'address'),
    city: field(formData, 'city'),
    postalCode: field(formData, 'postalCode'),
    country: field(formData, 'country') || 'United States',
    method: field(formData, 'method') === 'express' ? 'express' : 'standard',
  };
  const errors: Record<string, string> = {};
  if (!values.fullName) errors.fullName = 'Enter your full name.';
  if (!EMAIL.test(values.email)) errors.email = 'Enter an email address like name@example.com.';
  if (!values.address) errors.address = 'Enter your street address.';
  if (!values.city) errors.city = 'Enter your town or city.';
  if (!values.postalCode) errors.postalCode = 'Enter your ZIP or postal code.';
  if (!(COUNTRIES as readonly string[]).includes(values.country)) errors.country = 'Choose a country from the list.';
  if (Object.keys(errors).length) {
    return { errors, values, message: 'Please fix the highlighted fields.' };
  }
  const info: ShippingInfo = { ...values, method: values.method as ShippingInfo['method'] };
  const jar = await cookies();
  jar.set(SHIPPING_COOKIE, encodeJson(info), COOKIE_OPTIONS);
  redirect('/checkout/review');
}

export async function signUp(_prev: FormState, formData: FormData): Promise<FormState> {
  const values = { firstName: field(formData, 'firstName'), email: field(formData, 'email') };
  const password = typeof formData.get('password') === 'string' ? (formData.get('password') as string) : '';
  const errors: Record<string, string> = {};
  if (!values.firstName) errors.firstName = 'Enter your first name.';
  if (!EMAIL.test(values.email)) errors.email = 'Enter an email address like name@example.com.';
  else if (findAccount(values.email)) errors.email = 'There is already an account with this email. Log in instead.';
  const problems = passwordProblems(password);
  if (problems.length) {
    if (flawOn('passwordRules')) {
      // Flaw 4: a vague message, and the rules only show up now.
      return { message: 'Invalid input', values, showRules: true, errors: Object.keys(errors).length ? errors : undefined };
    }
    errors.password = `Your password needs ${problems.join(', ')}.`;
  }
  if (Object.keys(errors).length) return { errors, values, showRules: true };

  const account = createAccount({ firstName: values.firstName, email: values.email, password });
  const jar = await cookies();
  jar.set(USER_COOKIE, encodeURIComponent(account.email), COOKIE_OPTIONS);
  redirect('/account/welcome');
}

export async function logIn(_prev: FormState, formData: FormData): Promise<FormState> {
  const email = field(formData, 'email');
  const password = typeof formData.get('password') === 'string' ? (formData.get('password') as string) : '';
  if (!email || !password) {
    return { message: 'Enter your email address and password.', values: { email } };
  }
  const account = verifyLogin(email, password);
  if (!account) return { message: 'That email and password don’t match an account. Check them and try again.', values: { email } };
  const jar = await cookies();
  jar.set(USER_COOKIE, encodeURIComponent(account.email), COOKIE_OPTIONS);
  redirect('/account');
}

export async function logOut(): Promise<void> {
  const jar = await cookies();
  jar.delete(USER_COOKIE);
  redirect('/');
}

/** The payment form never charges anything and never stores or logs card data. */
export async function submitPayment(_prev: FormState, _formData: FormData): Promise<FormState> {
  return {
    ok: true,
    message: 'This is a demo store: no payment was taken and nothing will be shipped.',
  };
}

export async function sendContactMessage(_prev: FormState, formData: FormData): Promise<FormState> {
  const values = { name: field(formData, 'name'), email: field(formData, 'email'), message: field(formData, 'message') };
  const errors: Record<string, string> = {};
  if (!values.name) errors.name = 'Enter your name.';
  if (!EMAIL.test(values.email)) errors.email = 'Enter an email address like name@example.com.';
  if (values.message.length < 10) errors.message = 'Tell us a little more (at least 10 characters).';
  if (Object.keys(errors).length) return { errors, values };
  return { ok: true, message: `Thanks, ${values.name}! We reply within one business day.` };
}
