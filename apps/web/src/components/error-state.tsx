'use client';

// What an error boundary shows when a page's API data failed or was
// malformed: an error state the operator can retry, never a crashed page.

import { TriangleAlert } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { startTransition } from 'react';
import { Button } from '@/components/ui/button';

export function ErrorState({ reset }: { reset: () => void }) {
  const router = useRouter();
  // reset() alone re-renders the server output that already failed; the
  // refresh fetches it again, and the transition applies both together.
  const retry = () =>
    startTransition(() => {
      router.refresh();
      reset();
    });
  return (
    <div role="alert" className="flex flex-col items-center gap-3 rounded-xl border border-danger-border bg-danger-bg px-6 py-10 text-center">
      <TriangleAlert className="size-6 text-danger" />
      <p className="text-sm font-medium text-danger">
        The API returned something this page could not use, or could not be reached.
      </p>
      <Button variant="outline" size="sm" onClick={retry}>
        Try again
      </Button>
    </div>
  );
}
