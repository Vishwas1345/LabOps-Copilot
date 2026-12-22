import pino from 'pino';
import { redactSecrets } from './redact.js';

// The process logger exists before config is validated, so an unknown
// LOG_LEVEL falls back to info here and is reported by loadConfig instead of
// crashing pino at import with an unrelated message.
function levelFromEnv(): string {
  const level = process.env.LOG_LEVEL;
  return level && (level === 'silent' || level in pino.levels.values) ? level : 'info';
}

// Safety net, not the control (secrets are stripped where data enters):
// key-name redaction at any depth, plus header paths the walk cannot reach.
export function createLogger(
  destination?: pino.DestinationStream,
  level: string = levelFromEnv(),
): pino.Logger {
  return pino(
    {
      level,
      base: { service: 'labops-api' },
      formatters: {
        log: redactSecrets,
      },
      redact: {
        paths: [
          'req.headers.authorization',
          'req.headers.cookie',
          'req.headers["x-api-key"]',
          'req.headers["x-webhook-secret"]',
          'res.headers["set-cookie"]',
        ],
        censor: '[redacted]',
      },
      serializers: {
        err: pino.stdSerializers.err,
      },
    },
    destination,
  );
}

export const logger = createLogger();
