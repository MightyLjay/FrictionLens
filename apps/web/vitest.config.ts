import path from 'node:path';
import { vitestConfig } from '../../test-support/vitest-config';

export default vitestConfig({ withDb: true, alias: { '@': path.resolve(import.meta.dirname, 'src') } });
