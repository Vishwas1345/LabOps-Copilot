'use client';

// Any failed or malformed API response on a page lands here.

import { ErrorState } from '@/components/error-state';

export default function DashboardError({ reset }: { error: Error; reset: () => void }) {
  return <ErrorState reset={reset} />;
}
