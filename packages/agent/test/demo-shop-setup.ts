// Vitest globalSetup: a demo shop with every planted flaw switched on, on its own port.
import type { TestProject } from 'vitest/node';
import { startDemoShop, type StartedServer } from '../../../test-support/servers';

declare module 'vitest' {
  export interface ProvidedContext {
    demoShopUrl: string;
  }
}

let server: StartedServer | null = null;

export default async function setup(project: TestProject): Promise<() => Promise<void>> {
  server = await startDemoShop();
  project.provide('demoShopUrl', server.url);
  return async () => {
    await server?.stop();
  };
}
