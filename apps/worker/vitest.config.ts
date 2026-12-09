import { vitestConfig } from '../../test-support/vitest-config';

export default vitestConfig({ withDb: true, testTimeout: 60_000 });
