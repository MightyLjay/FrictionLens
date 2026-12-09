import nextVitals from 'eslint-config-next/core-web-vitals';
import nextTs from 'eslint-config-next/typescript';

const config = [
  ...nextVitals,
  ...nextTs,
  {
    rules: {
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
      // The demo shop is a classic multi-page store on purpose: plain links give every page a
      // real page load, which is what the FrictionLens personas measure.
      '@next/next/no-html-link-for-pages': 'off',
      // The hero image is served unoptimized on purpose (flaw 6).
      '@next/next/no-img-element': 'off',
    },
  },
  { ignores: ['.next/**', '.next-*/**', 'next-env.d.ts', 'node_modules/**'] },
];

export default config;
