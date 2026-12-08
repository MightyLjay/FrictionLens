import pino, { type Logger } from 'pino';

const root = pino({
  level: process.env.LOG_LEVEL || 'info',
  redact: {
    paths: [
      'password',
      '*.password',
      'secret',
      '*.secret',
      'token',
      '*.token',
      'apiKey',
      '*.apiKey',
      'headers.authorization',
      'headers.cookie',
      '*.encryptedPassword',
    ],
    censor: '[redacted]',
  },
});

export type { Logger };

export function createLogger(name: string, bindings: Record<string, unknown> = {}): Logger {
  return root.child({ service: name, ...bindings });
}

export const logger = root;
