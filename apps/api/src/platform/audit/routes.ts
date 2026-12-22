import type {
  FastifyBaseLogger,
  FastifyInstance,
  RawReplyDefaultExpression,
  RawRequestDefaultExpression,
  RawServerDefault,
} from 'fastify';
import { z } from 'zod';
import { listAudit } from './audit.js';

// The cursor is a seq, digits only, so it can never reach BigInt() malformed;
// 19 digits still go past bigint's maximum, which Postgres would refuse.
const MAX_SEQ = 9223372036854775807n;
const auditQuery = z
  .object({
    cursor: z
      .string()
      .regex(/^\d{1,19}$/)
      // Zod runs this even when the regex failed, so it re-checks the shape.
      .refine((value) => !/^\d+$/.test(value) || BigInt(value) <= MAX_SEQ)
      .optional(),
    limit: z.coerce.number().int().min(1).max(100).default(50),
  })
  .strict();

// Read-only; behind the session guard like every non-public route.
export function registerAuditRoutes<Logger extends FastifyBaseLogger>(
  app: FastifyInstance<
    RawServerDefault,
    RawRequestDefaultExpression,
    RawReplyDefaultExpression,
    Logger
  >,
): void {
  app.get('/api/audit', async (request) => {
    const page = await listAudit(auditQuery.parse(request.query));
    return { data: page.items, nextCursor: page.nextCursor };
  });
}
