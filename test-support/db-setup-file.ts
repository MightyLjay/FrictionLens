// Vitest setupFiles entry: points @fl/db at the test database before any test imports it.
import { inject } from 'vitest';

const url = inject('testDatabaseUrl');
if (url) process.env.DATABASE_URL = url;
process.env.FL_TEST_DB = url ? '1' : '';
