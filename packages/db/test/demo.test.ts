// Live demo (DEMO_MODE): one-click visitor sandboxes, and sites limited to the demo shop.
import { DEMO_VISITOR_EMAIL_DOMAIN, isDemoVisitorEmail } from '@fl/shared';
import { resetEnv } from '@fl/shared/server';
import { afterEach, describe, expect, it } from 'vitest';
import { prisma } from '../src/index';
import { createDemoVisitor, createOrganization, createSite } from '../src/services';
import { ValidationError } from '../src/tenant';
import { hasTestDb } from './fixtures';

describe.skipIf(!hasTestDb())('live demo sandboxes', () => {
  const savedShopUrl = process.env.DEMO_SHOP_URL;
  afterEach(() => {
    delete process.env.DEMO_MODE;
    if (savedShopUrl === undefined) delete process.env.DEMO_SHOP_URL;
    else process.env.DEMO_SHOP_URL = savedShopUrl;
    resetEnv();
  });

  it('creates a visitor at the reserved domain with a session that lasts as long as the sandbox', async () => {
    const before = Date.now();
    const { user, sessionToken, expires } = await createDemoVisitor(24);
    expect(user.email).toMatch(/^visitor-[a-z0-9]+@/);
    expect(user.email!.endsWith(`@${DEMO_VISITOR_EMAIL_DOMAIN}`)).toBe(true);
    expect(isDemoVisitorEmail(user.email)).toBe(true);
    expect(user.emailVerified).not.toBeNull();
    const session = await prisma.session.findUniqueOrThrow({ where: { sessionToken } });
    expect(session.userId).toBe(user.id);
    expect(expires.getTime() - before).toBeGreaterThanOrEqual(24 * 3600 * 1000 - 1000);
    expect(session.expires.getTime()).toBe(expires.getTime());
    const other = await createDemoVisitor(24);
    expect(other.user.email).not.toBe(user.email);
    expect(other.sessionToken).not.toBe(sessionToken);
  });

  it('in demo mode, accepts the demo shop and refuses any other site', async () => {
    process.env.DEMO_MODE = '1';
    process.env.DEMO_SHOP_URL = 'http://localhost:3002';
    resetEnv();
    const { user } = await createDemoVisitor(24);
    const org = await createOrganization({ name: 'Visitor team', ownerUserId: user.id });
    const ctx = { organizationId: org.id, userId: user.id };
    await expect(
      createSite(ctx, { name: 'Elsewhere', baseUrl: 'https://example.com', siteType: 'ECOMMERCE', environment: 'PRODUCTION' }),
    ).rejects.toBeInstanceOf(ValidationError);
    const shop = await createSite(ctx, {
      name: 'Pinecrest Supply Co. (demo shop)',
      baseUrl: 'http://localhost:3002/',
      siteType: 'ECOMMERCE',
      environment: 'STAGING',
    });
    expect(shop.organizationId).toBe(org.id);
  });

  it('in demo mode with no demo shop configured, refuses every site', async () => {
    process.env.DEMO_MODE = '1';
    delete process.env.DEMO_SHOP_URL;
    resetEnv();
    const { user } = await createDemoVisitor(24);
    const org = await createOrganization({ name: 'Visitor team', ownerUserId: user.id });
    await expect(
      createSite({ organizationId: org.id, userId: user.id }, { name: 'Shop', baseUrl: 'https://example.com', siteType: 'ECOMMERCE', environment: 'PRODUCTION' }),
    ).rejects.toBeInstanceOf(ValidationError);
  });
});
