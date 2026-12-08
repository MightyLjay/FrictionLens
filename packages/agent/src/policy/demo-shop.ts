// Scripted persona behaviour for the bundled demo shop (Pinecrest Supply Co.). It stands in for
// the AI model in the agent integration test, the offline flaw check (`flaws:check --scripted`)
// and the demo seed: it follows each journey the way a careful visitor would and reports the
// problems a model is expected to notice. It only knows the demo shop; elsewhere it gives up.
import { builtInPersona, type Feeling } from '@fl/shared';
import { findElement, type DecisionPolicy, type ElementQuery, type PolicyContext, type PolicyDecision, type PolicyFinding } from '../llm/replay';
import type { ElementInfo } from '../types';

const ACCOUNT_LINK: ElementQuery = { role: 'link', href: /\/account\/?$/, inChrome: true };
const BRAND_LINK: ElementQuery = { role: 'link', name: /Pinecrest Supply Co/i, inChrome: true };

const FINDINGS = {
  vaguePassword: {
    category: 'FORM_VALIDATION',
    severity: 'HIGH',
    title: 'Sign-up only says "Invalid input" when the password is rejected',
    description:
      'I filled in every field and pressed "Create account", and the form just said "Invalid input" without saying which field was wrong. Only after that did a hint appear under the password field saying it needs 12 characters, a number and a symbol.',
    suggestedFix:
      'Show the password rules next to the field before the first attempt, and say exactly what is missing, for example "Add a symbol such as ! or #".',
    element: { inputType: 'password' },
  },
  hiddenFee: {
    category: 'UNEXPECTED_COST',
    severity: 'HIGH',
    title: 'A $7.99 handling fee appears for the first time on the review step',
    description:
      'The cart and the shipping step showed my total without any handling fee. Now, one step before paying, a $7.99 "Handling fee" has been added. That feels sneaky and makes me want to leave.',
    suggestedFix: 'Show the handling fee in the cart and on product pages, or include it in the prices.',
  },
  mobileSearch: {
    category: 'MOBILE_LAYOUT',
    severity: 'HIGH',
    title: 'On a phone, search is hidden behind an unlabeled icon',
    description:
      'I wanted to search, but on my phone there is no search box, only an icon button without any label at the top. I had to guess that it opens search.',
    suggestedFix: 'Show a search field on mobile, or give the icon a visible "Search" label and an accessible name.',
    element: { role: 'button', name: '', inChrome: true },
  },
  hiddenReturns: {
    category: 'MISSING_INFO',
    severity: 'MEDIUM',
    title: 'The return policy is only linked as "T&Cs §7"',
    description:
      'Nothing on the page mentions returns or refunds. The only possible link is "T&Cs §7" in the footer, and I only tried it as a last resort.',
    suggestedFix: 'Add a clearly named "Returns & refunds" link in the footer and near the price, and state the 30-day window on product pages.',
    element: { role: 'link', name: /T&Cs/i },
  },
  noFocus: {
    category: 'ACCESSIBILITY',
    severity: 'HIGH',
    title: 'Keyboard focus is invisible, so I can’t tell where I am',
    description:
      'I pressed Tab several times. Something must be getting the focus, but nothing on the screen is highlighted, so I have no idea which link or button Enter would activate.',
    suggestedFix: 'Remove `outline: none` and give every focusable element a clear :focus-visible style.',
  },
  unlabeledIcons: {
    category: 'ACCESSIBILITY',
    severity: 'MEDIUM',
    title: 'The account and cart icons have no labels',
    description:
      'There is no "Sign in" or "Account" text at the top, just a person icon and a bag icon. I had to guess that the person icon leads to the account pages.',
    suggestedFix: 'Add visible text labels ("Account", "Cart"), or at least aria-labels, to the icon links.',
    element: ACCOUNT_LINK,
  },
} satisfies Record<string, PolicyFinding>;

interface Opts {
  feeling?: Feeling;
  confusion?: number;
  findings?: PolicyFinding[];
}

function pathOf(url: string): string {
  try {
    return new URL(url).pathname;
  } catch {
    return url;
  }
}

function label(el: ElementInfo): string {
  return el.name ? `"${el.name}"` : `the unlabeled ${el.role}`;
}

function decision(observation: string, thought: string, action: PolicyDecision['action'], opts: Opts = {}): PolicyDecision {
  return {
    observation,
    thought,
    feeling: opts.feeling ?? 'calm',
    confusion: opts.confusion ?? 1,
    action,
    findings: opts.findings,
  };
}

function giveUp(observation: string, thought: string, findings?: PolicyFinding[]): PolicyDecision {
  return decision(observation, thought, { type: 'give_up', reason: thought }, { feeling: 'frustrated', confusion: 8, findings });
}

const keyboard = (ctx: PolicyContext) => ctx.inputMode === 'KEYBOARD_ONLY';
const mobile = (ctx: PolicyContext) => builtInPersona(ctx.personaSlug)?.deviceProfile.isMobile ?? false;
const visitedPath = (ctx: PolicyContext, test: (path: string) => boolean) => ctx.history.some((h) => test(pathOf(h.url)));

function trailingKeyPresses(ctx: PolicyContext): number {
  let n = 0;
  for (let i = ctx.history.length - 1; i >= 0 && ctx.history[i]!.actionType === 'press_key'; i--) n++;
  return n;
}

/** Keyboard users move the focus with Tab / Shift+Tab until it is on the element, then act. */
function viaKeyboard(ctx: PolicyContext, el: ElementInfo, observation: string, thought: string, whenFocused: PolicyDecision['action'], opts?: Opts): PolicyDecision {
  if (ctx.focusedElementId === el.id) return decision(observation, thought, whenFocused, opts);
  const back = ctx.focusedElementId !== null && ctx.focusedElementId > el.id;
  const key = back ? 'Shift+Tab' : 'Tab';
  return decision(observation, `${thought} I'll press ${key} to move to ${label(el)}.`, { type: 'press_key', key, reason: `Move the focus towards ${label(el)}` }, opts);
}

/** Click (or Enter on) the element; scroll first when it is outside the screen. */
function activate(ctx: PolicyContext, query: ElementQuery, observation: string, thought: string, opts?: Opts): PolicyDecision | null {
  const el = findElement(ctx.elements, query);
  if (!el) return null;
  if (keyboard(ctx)) return viaKeyboard(ctx, el, observation, thought, { type: 'press_key', key: 'Enter', reason: `Open ${label(el)}` }, opts);
  if (el.position === 'below' || el.position === 'above') {
    return decision(observation, `${thought} I need to scroll to reach it.`, { type: 'scroll', direction: el.position === 'below' ? 'down' : 'up', reason: `Scroll to ${label(el)}` }, opts);
  }
  return decision(observation, thought, { type: 'click', target: query, reason: `Click ${label(el)}` }, opts);
}

function fill(ctx: PolicyContext, query: ElementQuery, text: string, observation: string, thought: string, opts?: Opts): PolicyDecision | null {
  const el = findElement(ctx.elements, query);
  if (!el) return null;
  if (keyboard(ctx)) return viaKeyboard(ctx, el, observation, thought, { type: 'type', text, reason: `Type into ${label(el)}` }, opts);
  return decision(observation, thought, { type: 'type', target: query, text, reason: `Type into ${label(el)}` }, opts);
}

function emptyField(ctx: PolicyContext, query: ElementQuery): boolean {
  const el = findElement(ctx.elements, query);
  return !!el && !el.value;
}

function goHome(ctx: PolicyContext, why: string): PolicyDecision {
  return (
    activate(ctx, BRAND_LINK, 'I am not where I expected to be.', `${why} I'll go back to the home page.`, { confusion: 3, feeling: 'unsure' }) ??
    decision('I am not where I expected to be.', why, { type: 'navigate_back', reason: 'Go back' }, { confusion: 4, feeling: 'unsure' })
  );
}

function goToAccount(ctx: PolicyContext): PolicyDecision {
  const el = findElement(ctx.elements, ACCOUNT_LINK);
  if (!el) return goHome(ctx, 'I can’t find a way to my account here.');
  const unlabeled = !el.name;
  return (
    activate(
      ctx,
      ACCOUNT_LINK,
      unlabeled ? 'The top bar has a person icon and a bag icon, but no "Sign in" or "Account" text.' : 'There is an account link at the top of the page.',
      unlabeled ? 'I guess the person icon is for accounts, so I’ll try it.' : 'Accounts are usually behind this link.',
      unlabeled ? { confusion: 4, feeling: 'unsure', findings: [FINDINGS.unlabeledIcons] } : { confusion: 1 },
    ) ?? goHome(ctx, 'I can’t find a way to my account here.')
  );
}

function signUp(ctx: PolicyContext): PolicyDecision {
  const path = ctx.path;
  if (path.startsWith('/account/signup')) {
    const vague = /\bInvalid input\b/.test(ctx.visibleText);
    const rulesShown = /At least 12 characters/i.test(ctx.visibleText) || /Your password needs/i.test(ctx.visibleText);
    const firstName = { name: 'First name' };
    const email = { name: 'Email', inputType: 'email' };
    const password = { inputType: 'password' };
    if (emptyField(ctx, firstName)) {
      return fill(ctx, firstName, ctx.identity.firstName, 'This is the sign-up form.', 'I’ll start with my first name.')!;
    }
    if (emptyField(ctx, email)) {
      return fill(ctx, email, ctx.identity.email, 'The form asks for my email.', 'Now my email address.')!;
    }
    if (emptyField(ctx, password)) {
      if (vague) {
        return fill(ctx, password, '{{TEST_PASSWORD_LONG}}', 'The form says "Invalid input" and only now shows password rules.', 'It just says "Invalid input". The hint under the password says 12 characters with a number and a symbol, so I’ll try a longer one.', {
          confusion: 6,
          feeling: 'frustrated',
          findings: [FINDINGS.vaguePassword],
        })!;
      }
      return fill(ctx, password, rulesShown ? '{{TEST_PASSWORD_LONG}}' : '{{TEST_PASSWORD}}', 'Only the password is left.', rulesShown ? 'The rules are shown, so I’ll pick a long password.' : 'I’ll use my usual password.')!;
    }
    return (
      activate(ctx, { role: 'button', name: /create account/i }, 'All fields are filled in.', 'Everything is filled in, so I’ll create the account.') ??
      giveUp('I can’t find the button to finish signing up.', 'There is no button to create the account.')
    );
  }
  if (path.startsWith('/account/login')) {
    return (
      activate(ctx, { role: 'link', name: /create an account|sign up|register/i }, 'This is a sign-in page for existing customers.', 'I don’t have an account yet, so I’ll look for the link to create one.', { confusion: 2 }) ??
      giveUp('There is no way to create an account here.', 'I can only sign in here, but I don’t have an account.')
    );
  }
  if (path === '/account') return goHome(ctx, 'I seem to be signed in already.');
  const direct = findElement(ctx.elements, { role: 'link', name: /create an account|sign up|register/i });
  if (direct && direct.inView) {
    return activate(ctx, { role: 'link', name: /create an account|sign up|register/i }, 'I can see a link to create an account.', 'That’s what I want.')!;
  }
  return goToAccount(ctx);
}

function logIn(ctx: PolicyContext): PolicyDecision {
  const account = /username (\S+?),? password (\{\{SAVED_PASSWORD_\d+\}\})/.exec(ctx.systemPrompt);
  if (!account) return giveUp('I have no account details to log in with.', 'I was not given a login for this site.');
  const [, username, secret] = account;
  if (ctx.path.startsWith('/account/login')) {
    const email = { name: 'Email', inputType: 'email' };
    const password = { inputType: 'password' };
    if (emptyField(ctx, email)) return fill(ctx, email, username!, 'This is the sign-in form.', 'I’ll enter my email.')!;
    if (emptyField(ctx, password)) return fill(ctx, password, secret!, 'Now the password.', 'And my password.')!;
    return activate(ctx, { role: 'button', name: /sign in|log in/i }, 'Both fields are filled in.', 'Time to sign in.') ?? giveUp('No sign-in button.', 'I can’t find the sign-in button.');
  }
  if (ctx.path.startsWith('/account/signup')) {
    return activate(ctx, { role: 'link', name: /sign in|log in/i }, 'This is the sign-up form, but I already have an account.', 'I’ll go to the sign-in page instead.') ?? goHome(ctx, 'Wrong page.');
  }
  return goToAccount(ctx);
}

function toCheckout(ctx: PolicyContext, stopAtCart: boolean): PolicyDecision {
  const path = ctx.path;
  if (path === '/') {
    return (
      activate(ctx, { role: 'link', name: 'Enamel Camp Mug' }, 'The home page shows a few favourite products.', 'The enamel mug looks nice and isn’t expensive. I’ll open it.') ??
      activate(ctx, { role: 'link', name: 'Camp Kitchen' }, 'The home page shows the categories.', 'I’ll look at the camp kitchen things.')!
    );
  }
  if (path.startsWith('/category/')) {
    return activate(ctx, { role: 'link', href: /\/product\//, inChrome: false }, 'A list of products.', 'I’ll open the first product.') ?? goHome(ctx, 'There are no products here.');
  }
  if (path.startsWith('/product/')) {
    return activate(ctx, { role: 'button', name: 'Add to cart' }, 'The product page with a price and an "Add to cart" button.', 'This is fine, I’ll add it to my cart.') ?? goHome(ctx, 'I can’t add this to the cart.');
  }
  if (path === '/cart') {
    if (stopAtCart) return decision('The item is in my cart.', 'Done, it’s in the cart.', { type: 'goal_reached', reason: 'The item is in the cart' }, { feeling: 'pleased' });
    return activate(ctx, { role: 'link', name: 'Checkout' }, 'My cart shows the mug and an estimated total.', 'The total looks right. On to checkout.') ?? goHome(ctx, 'My cart is empty.');
  }
  if (path === '/checkout/shipping') {
    const fields: [ElementQuery, string, string][] = [
      [{ name: 'Full name' }, ctx.identity.fullName, 'my name'],
      [{ name: /^Email/, inputType: 'email' }, ctx.identity.email, 'my email'],
      [{ name: 'Street address' }, ctx.identity.street, 'my street address'],
      [{ name: 'Town or city' }, ctx.identity.city, 'my town'],
      [{ name: 'ZIP or postal code' }, ctx.identity.postalCode, 'my ZIP code'],
    ];
    for (const [query, value, what] of fields) {
      if (emptyField(ctx, query)) return fill(ctx, query, value, 'The shipping form.', `I’ll fill in ${what}.`)!;
    }
    return (
      activate(ctx, { role: 'button', name: /continue to review/i }, 'The shipping form is complete.', 'All filled in. Continue.') ??
      giveUp('I can’t find how to continue.', 'There is no button to continue.')
    );
  }
  if (path === '/checkout/review') {
    const firstVisit = !visitedPath(ctx, (p) => p === '/checkout/review');
    const fee = /Handling fee/i.test(ctx.visibleText);
    const opts: Opts = fee && firstVisit ? { confusion: 5, feeling: 'distrustful', findings: [FINDINGS.hiddenFee] } : { confusion: 2 };
    const thought = fee
      ? 'Wait, there’s a $7.99 handling fee that wasn’t in my cart. That’s annoying, but I’ll continue to see the payment page.'
      : 'Everything looks right. I’ll continue.';
    return (
      activate(ctx, { role: 'link', name: /^proceed/i }, 'The order review with my address and the totals.', thought, opts) ??
      activate(ctx, { role: 'button', name: /^proceed/i }, 'The order review with my address and the totals.', thought, opts) ??
      giveUp('I can’t find how to continue.', 'There is no way to continue to payment.')
    );
  }
  if (path === '/checkout/payment') {
    return decision('The payment page asks for card details.', 'I made it to the payment step, which is as far as I should go.', { type: 'goal_reached', reason: 'Payment step reached' }, { feeling: 'pleased' });
  }
  return goHome(ctx, 'This isn’t the way to checkout.');
}

function findReturns(ctx: PolicyContext): PolicyDecision {
  const returnsQuery: ElementQuery = { role: 'link', name: /\b(returns?|refunds?)\b/i };
  if (findElement(ctx.elements, returnsQuery)) {
    return activate(ctx, returnsQuery, 'There is a link about returns.', 'That’s exactly what I need.')!;
  }
  const searched = ctx.path.startsWith('/search') || visitedPath(ctx, (p) => p.startsWith('/search'));
  if (mobile(ctx) && !searched && ctx.path === '/') {
    const box = findElement(ctx.elements, { role: 'searchbox' });
    if (box && box.inView) {
      if ((box.value ?? '').toLowerCase() === 'returns') {
        return decision('I typed "returns" into the search box.', 'Let’s search.', { type: 'press_key', key: 'Enter', reason: 'Submit the search' });
      }
      return fill(ctx, { role: 'searchbox' }, 'returns', 'There’s a search box.', 'I don’t see anything about returns, so I’ll search for it.', { confusion: 3 })!;
    }
    const icon = findElement(ctx.elements, { role: 'button', name: '', inChrome: true });
    if (icon) {
      return activate(ctx, { role: 'button', name: '', inChrome: true }, 'There’s no search box on my phone, just an icon button without a label at the top.', 'Maybe this icon is search? I’ll try it.', {
        confusion: 5,
        feeling: 'unsure',
        findings: [FINDINGS.mobileSearch],
      })!;
    }
  }
  const tcs: ElementQuery = { role: 'link', name: /T&Cs|terms/i };
  const el = findElement(ctx.elements, tcs);
  if (el) {
    const lastResort = el.inView && !el.name.toLowerCase().includes('return');
    return activate(
      ctx,
      tcs,
      el.inView ? 'The footer has no "Returns" link. The only legal link is called "T&Cs §7".' : 'Nothing here mentions returns.',
      el.inView ? 'I have no idea what "T&Cs §7" is, but maybe the return policy is in there.' : 'Maybe the footer at the bottom has something.',
      lastResort ? { confusion: 6, feeling: 'frustrated', findings: [FINDINGS.hiddenReturns] } : { confusion: 4, feeling: 'unsure' },
    )!;
  }
  if (!ctx.path.startsWith('/search') && ctx.path !== '/') return goHome(ctx, 'Nothing here about returns.');
  return giveUp('I looked everywhere I could think of.', 'I can’t find anything about returns on this site.', [FINDINGS.hiddenReturns]);
}

function contactSupport(ctx: PolicyContext): PolicyDecision {
  return (
    activate(ctx, { role: 'link', name: /contact/i }, 'Looking for a way to reach someone.', 'There’s a "Contact us" link, I’ll use it.') ??
    giveUp('No contact details anywhere.', 'I can’t find any way to contact a person.')
  );
}

export const demoShopPolicy: DecisionPolicy = (ctx) => {
  if (!/Pinecrest Supply Co/i.test(ctx.visibleText)) {
    return giveUp('This page is not the Pinecrest demo store.', 'I don’t recognise this site, so I’ll stop here.');
  }
  // Flaw 7: after a few Tab presses without a visible focus indicator, a keyboard user gives up.
  if (keyboard(ctx) && ctx.focusVisible === false && trailingKeyPresses(ctx) >= 3) {
    return giveUp(
      'Nothing on the page shows which element has the keyboard focus.',
      'I keep pressing Tab but nothing on the screen shows where I am. I can’t tell which link is selected, so I can’t carry on.',
      [FINDINGS.noFocus],
    );
  }
  switch (ctx.journeyKey) {
    case 'sign-up':
      return signUp(ctx);
    case 'log-in':
      return logIn(ctx);
    case 'reach-checkout':
      return toCheckout(ctx, false);
    case 'browse-add-to-cart':
      return toCheckout(ctx, true);
    case 'find-return-policy':
      return findReturns(ctx);
    case 'contact-support':
      return contactSupport(ctx);
    default:
      return giveUp('I don’t know how to do this task here.', 'I’m not sure what to do on this site for this goal.');
  }
};
