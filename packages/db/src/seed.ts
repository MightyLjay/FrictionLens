// `pnpm db:seed`: built-in personas and journey templates, plus the Stripe test-mode
// products and prices when STRIPE_SECRET_KEY is set (section 11). Safe to run repeatedly.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { PAID_PLANS, PLAN_LIMITS, type Plan } from '@fl/shared';
import { repoRoot } from '@fl/shared/server';
import Stripe from 'stripe';
import { prisma } from './index';
import { seedBuiltIns } from './seed-data';

const INTERVALS = ['MONTHLY', 'ANNUAL'] as const;

async function findOrCreateProduct(stripe: Stripe, plan: Plan): Promise<Stripe.Product> {
  for await (const product of stripe.products.list({ active: true, limit: 100 })) {
    if (product.metadata?.frictionlens_plan === plan) return product;
  }
  return stripe.products.create({
    name: `FrictionLens ${PLAN_LIMITS[plan].name}`,
    description: `${PLAN_LIMITS[plan].runsPerMonth} runs per month, ${PLAN_LIMITS[plan].sites} site${PLAN_LIMITS[plan].sites === 1 ? '' : 's'}`,
    metadata: { frictionlens_plan: plan },
  });
}

/** Writes values into .env for keys that are missing or empty there. */
function fillEnv(values: Record<string, string>): string[] {
  const file = path.join(repoRoot(), '.env');
  if (!existsSync(file)) return [];
  let text = readFileSync(file, 'utf8');
  const filled: string[] = [];
  for (const [key, value] of Object.entries(values)) {
    const re = new RegExp(`^${key}=(.*)$`, 'm');
    const match = re.exec(text);
    if (match && match[1]!.trim() !== '') continue;
    text = match ? text.replace(re, `${key}=${value}`) : `${text.replace(/\s*$/, '\n')}${key}=${value}\n`;
    filled.push(key);
  }
  if (filled.length) writeFileSync(file, text);
  return filled;
}

async function seedStripe(): Promise<void> {
  const key = process.env.STRIPE_SECRET_KEY?.trim();
  if (!key) {
    console.log('Stripe: STRIPE_SECRET_KEY is empty, so no products or prices were created.');
    return;
  }
  if (!/^(sk|rk)_test_/.test(key)) {
    console.log('Stripe: the seed only creates products with a test-mode key (sk_test_...). Skipped.');
    return;
  }
  const stripe = new Stripe(key);
  const ids: Record<string, string> = {};
  for (const plan of PAID_PLANS) {
    let product: Stripe.Product | null = null;
    for (const interval of INTERVALS) {
      const lookupKey = `frictionlens_${plan.toLowerCase()}_${interval.toLowerCase()}`;
      const existing = await stripe.prices.list({ lookup_keys: [lookupKey], active: true, limit: 1 });
      let price = existing.data[0];
      if (!price) {
        product ??= await findOrCreateProduct(stripe, plan);
        const limits = PLAN_LIMITS[plan];
        price = await stripe.prices.create({
          product: product.id,
          currency: 'usd',
          unit_amount: (interval === 'MONTHLY' ? limits.priceMonthlyUsd : limits.priceAnnualUsd) * 100,
          recurring: { interval: interval === 'MONTHLY' ? 'month' : 'year' },
          lookup_key: lookupKey,
          metadata: { frictionlens_plan: plan, frictionlens_interval: interval },
        });
        console.log(`Stripe: created ${lookupKey} (${price.id}).`);
      }
      ids[`STRIPE_PRICE_${plan}_${interval}`] = price.id;
    }
  }
  const filled = fillEnv(ids);
  console.log('Stripe test-mode price ids:');
  for (const [k, v] of Object.entries(ids)) console.log(`  ${k}=${v}`);
  if (filled.length) console.log(`Wrote ${filled.length} price id(s) into .env.`);
}

async function main(): Promise<void> {
  const counts = await seedBuiltIns();
  console.log(`Seeded ${counts.personas} built-in personas and ${counts.templates} journey templates.`);
  await seedStripe();
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
