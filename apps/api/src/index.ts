import { buildApp } from './app.js';
import { loadConfig } from './platform/config/env.js';
import { prisma } from './db.js';
import { logger } from './platform/observability/logger.js';
import { initTracing } from './platform/observability/tracing.js';

async function main() {
  // Throws ConfigError before anything binds; the catch below logs and exits.
  const config = loadConfig();
  const tracing = initTracing({
    serviceName: 'labops-api',
    otlpEndpoint: config.OTEL_EXPORTER_OTLP_ENDPOINT,
  });
  const app = await buildApp({ config });

  // Once only: one Ctrl+C under a dev runner can arrive twice. A failed step
  // still exits rather than leaving a half-stopped process.
  let stopping = false;
  const shutdown = (signal: NodeJS.Signals) => {
    if (stopping) return;
    stopping = true;
    void (async () => {
      logger.info({ signal }, 'shutting down');
      await app.close();
      await tracing.shutdown();
      await prisma.$disconnect();
    })().then(
      () => process.exit(0),
      (error: unknown) => {
        logger.error({ err: error }, 'shutdown failed');
        process.exit(1);
      },
    );
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);

  await app.listen({ host: config.API_HOST, port: config.API_PORT });
}

main().catch((error: unknown) => {
  logger.fatal({ err: error }, 'api failed to start');
  process.exit(1);
});