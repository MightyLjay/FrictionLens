// Journey templates (seeded with isTemplate = true). Placeholders like {{productQuery}}
// are filled in when a journey is created from the template.
import type { SuccessCriteria } from './criteria';
import type { SiteType } from './enums';

export interface JourneyTemplate {
  key: string;
  name: string;
  goal: string;
  successCriteria: SuccessCriteria;
  startPath: string;
  stopBeforePayment: boolean;
  maxSteps: number;
  /** Placeholders the user fills in, with an example value. */
  variables: { name: string; label: string; example: string }[];
  /** A journey that needs a saved test account. */
  needsCredentials?: boolean;
  /** Is this the journey that represents a purchase (used for revenue at risk)? */
  isPurchase?: boolean;
  description: string;
}

/**
 * Regex fragment for "/account" that is not a sign-up, log-in or password page. Those pages
 * often live under /account, and reaching them must not count as having an account.
 */
const NOT_AUTH_PAGE = '(?![\\/-]?(sign-?up|sign-?in|log-?in|register|create|new|join|forgot|reset))';

export const JOURNEY_TEMPLATES: JourneyTemplate[] = [
  {
    key: 'sign-up',
    name: 'Sign up',
    goal: 'Create a new account with the test identity.',
    successCriteria: [
      // /account counts, but not the sign-up or log-in pages that often live under it.
      { type: 'URL_CONTAINS', value: `/\\/(welcome|dashboard)\\b|\\/account${NOT_AUTH_PAGE}/i` },
      { type: 'TEXT_VISIBLE', value: 'verify your email' },
    ],
    startPath: '/',
    stopBeforePayment: true,
    maxSteps: 30,
    variables: [],
    description: 'A new visitor creates an account.',
  },
  {
    key: 'log-in',
    name: 'Log in',
    goal: 'Log in with the saved test account.',
    successCriteria: [
      { type: 'URL_CONTAINS', value: `/\\/dashboard\\b|\\/account${NOT_AUTH_PAGE}/i` },
      { type: 'TEXT_VISIBLE', value: '/\\b(sign|log) ?out\\b/i' },
    ],
    startPath: '/',
    stopBeforePayment: true,
    maxSteps: 25,
    variables: [],
    needsCredentials: true,
    description: 'A returning customer logs in with a saved test account.',
  },
  {
    key: 'find-product',
    name: 'Find a product by search',
    goal: 'Find "{{productQuery}}" using the site\'s search.',
    successCriteria: [{ type: 'ELEMENT_VISIBLE', value: 'h1:has-text("{{productQuery}}")' }],
    startPath: '/',
    stopBeforePayment: true,
    maxSteps: 20,
    variables: [{ name: 'productQuery', label: 'Product to search for', example: 'trail backpack' }],
    description: 'The visitor uses search to find a specific product.',
  },
  {
    key: 'browse-add-to-cart',
    name: 'Browse and add to cart',
    goal: 'Find any {{category}} item under {{budget}} and add it to the cart.',
    successCriteria: [
      { type: 'TEXT_VISIBLE', value: '/\\b[1-9]\\d*\\s+items?\\s+in\\s+(your\\s+)?(cart|bag|basket)\\b/i' },
      { type: 'ELEMENT_VISIBLE', value: '[data-cart-count]:not([data-cart-count="0"])' },
    ],
    startPath: '/',
    stopBeforePayment: true,
    maxSteps: 25,
    variables: [
      { name: 'category', label: 'Category', example: 'jacket' },
      { name: 'budget', label: 'Budget', example: '$100' },
    ],
    description: 'The visitor browses categories and adds a matching item to the cart.',
  },
  {
    key: 'reach-checkout',
    name: 'Reach checkout',
    goal: 'Add any product to the cart and go to checkout. Stop at the payment step.',
    successCriteria: [
      { type: 'TEXT_VISIBLE', value: '/\\b(card number|payment (details|method|information))\\b/i' },
      { type: 'ELEMENT_VISIBLE', value: 'input[autocomplete="cc-number"]' },
    ],
    startPath: '/',
    stopBeforePayment: true,
    maxSteps: 30,
    variables: [],
    isPurchase: true,
    description: 'The visitor adds a product to the cart and reaches the payment step.',
  },
  {
    key: 'find-return-policy',
    name: 'Find the return policy',
    goal: 'Find out how to return an item and how many days you have to do it.',
    successCriteria: [
      {
        type: 'TEXT_VISIBLE',
        value: '/return[^.]{0,120}?\\b\\d{1,3}\\s*-?\\s*days?\\b|\\b\\d{1,3}\\s*-?\\s*days?\\b[^.]{0,120}?return/i',
      },
    ],
    startPath: '/',
    stopBeforePayment: true,
    maxSteps: 20,
    variables: [],
    description: 'The visitor looks for the return window before buying.',
  },
  {
    key: 'contact-support',
    name: 'Contact support',
    goal: 'Find a way to reach a human for help.',
    successCriteria: [
      { type: 'ELEMENT_VISIBLE', value: 'a[href^="mailto:"], a[href^="tel:"], form:has(textarea)' },
      { type: 'TEXT_VISIBLE', value: '/\\b(live chat|chat with us|call us)\\b/i' },
    ],
    startPath: '/',
    stopBeforePayment: true,
    maxSteps: 15,
    variables: [],
    description: 'The visitor looks for an email address, phone number, chat or contact form.',
  },
  {
    key: 'book-appointment',
    name: 'Book an appointment',
    goal: 'Book the earliest available appointment slot. Stop before the final confirmation.',
    successCriteria: [
      { type: 'TEXT_VISIBLE', value: '/\\b(review|confirm)\\s+(your\\s+)?(booking|appointment)\\b/i' },
    ],
    startPath: '/',
    stopBeforePayment: true,
    maxSteps: 25,
    variables: [],
    description: 'The visitor books the earliest slot and stops at the review step.',
  },
  {
    key: 'custom',
    name: 'Custom',
    goal: '',
    successCriteria: [],
    startPath: '/',
    stopBeforePayment: true,
    maxSteps: 25,
    variables: [],
    description: 'A free-text goal you write, with 1–3 success rules you define.',
  },
];

export function journeyTemplate(key: string): JourneyTemplate | undefined {
  return JOURNEY_TEMPLATES.find((t) => t.key === key);
}

/** Journeys pre-selected by the onboarding wizard, by site type. */
export const ONBOARDING_JOURNEYS: Record<SiteType, string[]> = {
  ECOMMERCE: ['sign-up', 'reach-checkout'],
  SAAS: ['sign-up', 'log-in'],
  OTHER: ['sign-up', 'contact-support'],
};

/** Journeys used by the demo shop acceptance check (section 12). */
export const DEMO_ACCEPTANCE_JOURNEYS = ['sign-up', 'reach-checkout', 'find-return-policy'];
