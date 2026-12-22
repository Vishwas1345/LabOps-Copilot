'use client';

// Catches what the dashboard's own boundary cannot: a failure in its layout
// (the operator lookup) or on the login page, which would otherwise get
// Next's bare error page.

import { ErrorState } from '@/components/error-state';

export default function RootError({ reset }: { error: Error; reset: () => void }) {
  return (
    <main className="flex h-full items-center justify-center px-4">
      <div className="w-full max-w-md">
        <ErrorState reset={reset} />
      </div>
    </main>
  );
}
