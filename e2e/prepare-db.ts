// Creates, migrates and seeds the isolated test database before the e2e servers start. The seed
// adds the built-in personas and journey templates, which onboarding offers; a fresh database
// (as on CI) has none. Only the built-ins: nothing touches Stripe or .env.
import { prepareTestDatabase } from '../test-support/db-global-setup';

process.env.FL_REQUIRE_DB = '1';
process.env.DATABASE_URL = await prepareTestDatabase();
// Imported after DATABASE_URL points at the test database, which the Prisma client reads on load.
const { seedBuiltIns } = await import('../packages/db/src/seed-data');
const { prisma } = await import('../packages/db/src/index');
await seedBuiltIns();
await prisma.$disconnect();
