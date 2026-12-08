// Test identity for a run (section 6: never real PII). Generated with faker, seeded by the
// run id so a retried run uses the same identity. Passwords and card data are given to the
// model only as {{PLACEHOLDERS}}; the executor substitutes the real values when typing.
import { createHash, randomBytes } from 'node:crypto';
import { allLocales, en, Faker, type LocaleDefinition } from '@faker-js/faker';
import type { EngineCredential } from './types';

const COUNTRY_LOCALES: Record<string, keyof typeof allLocales> = {
  US: 'en_US',
  GB: 'en_GB',
  IE: 'en_IE',
  CA: 'en_CA',
  AU: 'en_AU',
  IN: 'en_IN',
  ZA: 'en_ZA',
  DE: 'de',
  AT: 'de_AT',
  CH: 'de_CH',
  FR: 'fr',
  BE: 'fr_BE',
  ES: 'es',
  MX: 'es_MX',
  IT: 'it',
  NL: 'nl',
  PT: 'pt_PT',
  BR: 'pt_BR',
  SE: 'sv',
  NO: 'nb_NO',
  DK: 'da',
  FI: 'fi',
  PL: 'pl',
  CZ: 'cs_CZ',
  JP: 'ja',
  KR: 'ko',
  CN: 'zh_CN',
  TW: 'zh_TW',
};

export interface TestIdentity {
  firstName: string;
  lastName: string;
  fullName: string;
  email: string;
  phone: string;
  street: string;
  city: string;
  state: string;
  postalCode: string;
  country: string;
}

/** Values substituted into typed text; keys are the placeholder names without braces. */
export type SecretValues = Record<string, string>;

function seedFrom(runId: string): number {
  return createHash('sha256').update(runId).digest().readUInt32BE(0);
}

function strongPassword(length: number): string {
  const lower = 'abcdefghjkmnpqrstuvwxyz';
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const digits = '23456789';
  const symbols = '!#%+?';
  const all = lower + upper + digits + symbols;
  const bytes = randomBytes(length);
  const chars = [upper[bytes[0]! % upper.length]!, digits[bytes[1]! % digits.length]!, symbols[bytes[2]! % symbols.length]!];
  for (let i = 3; i < length; i++) chars.push(all[bytes[i]! % all.length]!);
  // lower case first so the password never starts with a symbol
  return lower[bytes[length - 1]! % lower.length]! + chars.join('').slice(0, length - 1);
}

export function createTestIdentity(runId: string, country: string, emailDomain: string): TestIdentity {
  const localeKey = COUNTRY_LOCALES[country.toUpperCase()] ?? 'en_US';
  const locale = allLocales[localeKey] as LocaleDefinition;
  const faker = new Faker({ locale: [locale, en] });
  faker.seed(seedFrom(runId));
  const firstName = faker.person.firstName();
  const lastName = faker.person.lastName();
  const shortId = runId.slice(-10).toLowerCase().replace(/[^a-z0-9]/g, '');
  return {
    firstName,
    lastName,
    fullName: `${firstName} ${lastName}`,
    email: `run-${shortId}@${emailDomain}`,
    phone: faker.phone.number({ style: 'national' }),
    street: faker.location.streetAddress(),
    city: faker.location.city(),
    state: faker.location.state(),
    postalCode: faker.location.zipCode(),
    country: country.toUpperCase(),
  };
}

export interface IdentityBundle {
  identity: TestIdentity;
  /** Plain-language description used in the persona prompt. */
  description: string;
  /** Extra instructions appended to the system prompt (saved logins, staging test cards). */
  extraInstructions: string[];
  secrets: SecretValues;
}

export function buildIdentityBundle(opts: {
  runId: string;
  country: string;
  emailDomain: string;
  credentials: EngineCredential[];
  allowTestCard: boolean;
}): IdentityBundle {
  const identity = createTestIdentity(opts.runId, opts.country, opts.emailDomain);
  // ~10 characters: accepted by typical sites; the long variant is for strict password rules.
  const secrets: SecretValues = {
    TEST_PASSWORD: strongPassword(10),
    TEST_PASSWORD_LONG: strongPassword(16),
  };
  const description = [
    `name ${identity.fullName}`,
    `email ${identity.email}`,
    `phone ${identity.phone}`,
    `address ${identity.street}, ${identity.city}, ${identity.state} ${identity.postalCode}, ${identity.country}`,
    'password {{TEST_PASSWORD}} (if the site asks for a longer or stronger password, use {{TEST_PASSWORD_LONG}})',
  ].join('; ');

  const extra: string[] = [];
  const accounts = opts.credentials.filter((c) => c.kind === 'ACCOUNT');
  accounts.forEach((c, i) => {
    const key = `SAVED_PASSWORD_${i + 1}`;
    secrets[key] = c.password;
    extra.push(`To log in, use the saved test account "${c.label}": username ${c.username}, password {{${key}}}.`);
  });
  const card = opts.credentials.find((c) => c.kind === 'TEST_CARD');
  if (opts.allowTestCard && card) {
    const [expiry = '12/34', cvc = '123'] = card.password.split(/\s*[,;|]\s*/);
    secrets.CARD_NUMBER = card.username.replace(/\s+/g, '');
    secrets.CARD_EXPIRY = expiry;
    secrets.CARD_CVC = cvc;
    extra.push(
      'This is a staging site. If the goal requires paying, you may use the test card {{CARD_NUMBER}}, expiry {{CARD_EXPIRY}}, CVC {{CARD_CVC}}.',
    );
  }
  return { identity, description, extraInstructions: extra, secrets };
}

/** Replaces {{KEY}} placeholders with secret values. Unknown placeholders are kept. */
export function fillSecrets(text: string, secrets: SecretValues): string {
  return text.replace(/\{\{\s*([A-Z0-9_]+)\s*\}\}/g, (whole, key: string) => secrets[key] ?? whole);
}

export function containsSecretPlaceholder(text: string): boolean {
  return /\{\{\s*[A-Z0-9_]+\s*\}\}/.test(text);
}
