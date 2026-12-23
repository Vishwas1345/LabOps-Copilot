// Worker process entrypoint. Runs jobs, the reconciler and the approval
// expiry sweep; never serves HTTP.

import { loadConfig } from './platform/config/env.js';
import type { Config } from './platform/config/env.js';
import { prisma } from './db.js';
import { handleCorrelate } from './modules/incidents/jobs/correlate.job.js';
import { createGeminiProvider } from './modules/investigations/providers/gemini-provider.js';
import { fixtureProvider } from './modules/investigations/providers/fixture-provider.js';
import type { LlmProvider } from './modules/investigations/providers/provider.js';
import { createInvestigateJob } from './modules/investigations/jobs/investigate.job.js';
import { closeQueues } from './platform/jobs/queues.js';
import { reconcileJobs } from './platform/jobs/reconcile.js';
import { createExecuteJob } from './modules/recovery/jobs/execute.job.js';
import { expireStaleApprovals } from './modules/recovery/services/expire.js';
import { createWorker } from './platform/jobs/worker.js';
import { logger } from './platform/observability/logger.js';
import { initTracing } from './platform/observability/tracing.js';

const RECONCILE_INTERVAL_MS = 60_000;

// A closed registry rather than an index into an object literal: an
// unregistered provider name fails loudly at startup instead of quietly
// becoming undefined. The worker cannot investigate without a provider.
function providerFor(config: Config): LlmProvider {
  if (config.LLM_PROVIDER === 'fixture') return fixtureProvider;

  // Config guarantees the key is present for a real provider, so this is a
  // narrowing, not a guess.
  if (config.LLM_API_KEY === undefined) {
    throw new Error('LLM_API_KEY is required for a real provider');
  }

  return createGeminiProvider({
    apiKey: config.LLM_API_KEY,
    model: config.LLM_MODEL,
    baseUrl: config.LLM_BASE_URL,
    maxAttempts: config.LLM_MAX_ATTEMPTS,
  });
}

async function main() {
  const config = loadConfig();
  const tracing = initTracing({
    serviceName: 'labops-worker',
    otlpEndpoint: config.OTEL_EXPORTER_OTLP_ENDPOINT,
  });
  const log = logger.child({ process: 'worker' });

  const investigate = createInvestigateJob(providerFor(config), {
    timeoutMs: config.LLM_TIMEOUT_MS,
    approvalTtlMs: config.APPROVAL_TTL_MINUTES * 60_000,
  });
  const execute = createExecuteJob();
  const workers = [
    createWorker('correlate', { correlate: { span: 'incident.correlate', handle: handleCorrelate } }, log),
    createWorker('investigate', { investigate }, log),
    createWorker('execute', { execute }, log),
  ];

  const reconcile = () =>
    reconcileJobs(new Date(), {
      investigate: investigate.onExhausted,
      execute: execute.onExhausted,
    })
      .then((outcome) => log.info(outcome, 'reconciled jobs'))
      .catch((error: unknown) => log.error({ err: error }, 'reconcile failed'));
  const sweep = () =>
    expireStaleApprovals()
      .then((expired) => expired > 0 && log.info({ expired }, 'expired stale approvals'))
      .catch((error: unknown) => log.error({ err: error }, 'approval sweep failed'));
  // One tick for both housekeeping jobs; each is safe to run in every worker.
  // Each step catches its own failure, so a tick never rejects.
  const tick = () => Promise.all([reconcile(), sweep()]);
  await tick();
  const timer = setInterval(() => void tick(), RECONCILE_INTERVAL_MS);

  // Let the active job finish before exiting; BullMQ retries it if killed.
  // Once only: one Ctrl+C under a dev runner can arrive twice. A failed step
  // still exits rather than leaving a half-stopped process.
  let stopping = false;
  const shutdown = (signal: NodeJS.Signals) => {
    if (stopping) return;
    stopping = true;
    void (async () => {
      log.info({ signal }, 'shutting down');
      clearInterval(timer);
      await Promise.all(workers.map((worker) => worker.close()));
      await closeQueues();
      await tracing.shutdown();
      await prisma.$disconnect();
    })().then(
      () => process.exit(0),
      (error: unknown) => {
        log.error({ err: error }, 'shutdown failed');
        process.exit(1);
      },
    );
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
  log.info('worker started');
}

main().catch((error: unknown) => {
  logger.fatal({ err: error }, 'worker failed to start');
  process.exit(1);
});
