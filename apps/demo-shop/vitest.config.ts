import path from 'node:path';
import { vitestConfig } from '../../test-support/vitest-config';

export default vitestConfig({ alias: { '@': path.resolve(import.meta.dirname, 'src') } });
