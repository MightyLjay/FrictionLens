// The local demo organization used by the CLIs and the demo seed: "Pinecrest Demo", which
// owns the bundled demo shop as a verified site. It is on the Agency plan so local testing
// is not capped by Free-plan run limits; it has no Stripe subscription.
import { prisma, type Journey, type Organization, type Site } from '@fl/db';
import { seedBuiltIns } from '@fl/db/seed-data';
import { addTemplateJourneys, createOrganization, createSite, normalizeBaseUrl, verifySite } from '@fl/db/services';
import { DEMO_OWNER_EMAIL } from '@fl/shared';
import { env } from '@fl/shared/server';

export { DEMO_OWNER_EMAIL };

export interface DemoSetup {
  org: Organization;
  site: Site;
  journeys: Journey[];
}

export async function ensureDemoOrganization(): Promise<Organization> {
  await seedBuiltIns();
  const user = await prisma.user.upsert({
    where: { email: DEMO_OWNER_EMAIL },
    create: { email: DEMO_OWNER_EMAIL, name: 'Demo owner' },
    update: {},
  });
  const membership = await prisma.membership.findFirst({ where: { userId: user.id }, include: { organization: true } });
  if (membership) return membership.organization;
  const org = await createOrganization({ name: 'Pinecrest Demo', ownerUserId: user.id });
  return prisma.organization.update({ where: { id: org.id }, data: { plan: 'AGENCY', onboardedAt: new Date() } });
}

/** The verified demo shop site, created and verified on first use (the demo shop must be running). */
export async function ensureDemoSite(org: Organization, baseUrl = env().DEMO_SHOP_URL): Promise<Site> {
  const url = normalizeBaseUrl(baseUrl);
  let site = await prisma.site.findFirst({ where: { organizationId: org.id, baseUrl: url } });
  if (!site) {
    site = await createSite(
      { organizationId: org.id },
      { name: 'Pinecrest Supply Co. (demo shop)', baseUrl: url, siteType: 'ECOMMERCE', environment: 'STAGING' },
    );
  }
  if (!site.verifiedAt) {
    const { site: checked, result } = await verifySite({ organizationId: org.id }, site.id);
    if (!result.ok) {
      throw new Error(
        `Could not verify the demo shop at ${url}. Is it running? Start it with \`pnpm --filter @fl/demo-shop dev\`.\n${result.details.join('\n')}`,
      );
    }
    site = checked;
  }
  return site;
}

export async function ensureDemoSetup(journeyKeys: string[]): Promise<DemoSetup> {
  const org = await ensureDemoOrganization();
  const site = await ensureDemoSite(org);
  const journeys = await addTemplateJourneys({ organizationId: org.id }, site.id, journeyKeys);
  return { org, site, journeys };
}
