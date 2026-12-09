// Creates and migrates the isolated test database before the e2e servers start.
import { prepareTestDatabase } from '../test-support/db-global-setup';

process.env.FL_REQUIRE_DB = '1';
await prepareTestDatabase();
