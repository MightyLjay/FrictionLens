// Prisma 7 configuration. The CLI looks for prisma7.config.ts in the package folder.
import { existsSync } from 'node:fs';
import path from 'node:path';
import { defineConfig } from 'prisma/config';

// Load the monorepo's root .env (Prisma does not load .env files on its own).
let dir = process.cwd();
for (let i = 0; i < 5; i++) {
  if (existsSync(path.join(dir, 'pnpm-workspace.yaml'))) {
    const file = path.join(dir, '.env');
    if (existsSync(file)) process.loadEnvFile(file);
    break;
  }
  dir = path.dirname(dir);
}

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
    seed: 'tsx src/seed.ts',
  },
  datasource: {
    url: process.env.DATABASE_URL || 'postgresql://frictionlens:frictionlens@localhost:5432/frictionlens',
  },
});
