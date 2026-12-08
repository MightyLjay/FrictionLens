// Shopper accounts of the demo store, kept in memory: they last until the server restarts.
// One built-in account (shopper@pinecrest.example) always exists for the "Log in" journey.
import { createHash, timingSafeEqual } from 'node:crypto';

export interface Account {
  firstName: string;
  email: string;
  passwordHash: string;
  createdAt: number;
}

export const DEMO_ACCOUNT_EMAIL = 'shopper@pinecrest.example';
export const PASSWORD_RULES = 'At least 12 characters, including a number and a symbol.';
const MAX_ACCOUNTS = 5000;

const registry = globalThis as unknown as { __pinecrestAccounts?: Map<string, Account> };

function accounts(): Map<string, Account> {
  if (!registry.__pinecrestAccounts) registry.__pinecrestAccounts = new Map();
  return registry.__pinecrestAccounts;
}

function hashPassword(email: string, password: string): string {
  return createHash('sha256').update(`pinecrest:${email}:${password}`).digest('hex');
}

export function demoAccountPassword(): string {
  return process.env.DEMO_SHOP_ACCOUNT_PASSWORD?.trim() || 'Pinecrest-Trail-2026';
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function findAccount(email: string): Account | undefined {
  const key = normalizeEmail(email);
  if (key === DEMO_ACCOUNT_EMAIL) {
    return { firstName: 'Robin', email: DEMO_ACCOUNT_EMAIL, passwordHash: hashPassword(key, demoAccountPassword()), createdAt: 0 };
  }
  return accounts().get(key);
}

/** The rules a new password breaks (empty when it is fine). */
export function passwordProblems(password: string): string[] {
  const problems: string[] = [];
  if (password.length < 12) problems.push(`at least 12 characters (yours has ${password.length})`);
  if (!/\d/.test(password)) problems.push('a number');
  if (!/[^A-Za-z0-9]/.test(password)) problems.push('a symbol such as ! or #');
  return problems;
}

export function createAccount(input: { firstName: string; email: string; password: string }): Account {
  const store = accounts();
  if (store.size >= MAX_ACCOUNTS) {
    // Keep memory bounded on long-running demo servers: drop the oldest accounts.
    const oldest = [...store.values()].sort((a, b) => a.createdAt - b.createdAt).slice(0, 500);
    for (const a of oldest) store.delete(a.email);
  }
  const email = normalizeEmail(input.email);
  const account: Account = {
    firstName: input.firstName.trim(),
    email,
    passwordHash: hashPassword(email, input.password),
    createdAt: Date.now(),
  };
  store.set(email, account);
  return account;
}

export function verifyLogin(email: string, password: string): Account | null {
  const account = findAccount(email);
  if (!account) return null;
  const expected = Buffer.from(account.passwordHash, 'hex');
  const actual = Buffer.from(hashPassword(account.email, password), 'hex');
  return expected.length === actual.length && timingSafeEqual(expected, actual) ? account : null;
}
