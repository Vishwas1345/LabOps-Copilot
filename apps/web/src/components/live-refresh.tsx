'use client';

// One live stream per tab, mounted in the dashboard layout, which stays
// mounted across navigation: a per-page stream reopened on every click, and
// each closed one held an API stream open for about a minute (Next notices a
// gone browser late). The page filter follows the URL without reconnecting.
// A burst of events becomes one refresh; a stream the browser gave up on is
// reopened, and the indicator says whether updates are flowing.

import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { incidentFromPath, isRelevant } from '@/lib/live';

const DEBOUNCE_MS = 300;
const REOPEN_MIN_MS = 5_000;
const REOPEN_MAX_MS = 60_000;

export function LiveRefresh() {
  // Refs, not effect dependencies: the stream opens once, on mount, whatever
  // the page or the router instance does afterwards.
  const router = useRef(useRouter());
  const incidentId = useRef<string | undefined>(undefined);
  incidentId.current = incidentFromPath(usePathname());
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    let source: EventSource;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let reopen: ReturnType<typeof setTimeout> | undefined;
    let delay = REOPEN_MIN_MS;
    const refresh = () => {
      clearTimeout(timer);
      timer = setTimeout(() => router.current.refresh(), DEBOUNCE_MS);
    };
    const open = () => {
      source = new EventSource('/api/events/stream');
      source.onopen = () => {
        setConnected(true);
        delay = REOPEN_MIN_MS;
      };
      source.onerror = () => {
        setConnected(false);
        // A non-200 reply (API down, expired session) closes an EventSource
        // for good; only a dropped connection is retried by the browser.
        if (source.readyState !== EventSource.CLOSED) return;
        // The refresh re-runs the layout's session check, which sends a dead
        // session to login; the reopen backs off so a 401 is not a 5 s loop.
        router.current.refresh();
        reopen = setTimeout(open, delay);
        delay = Math.min(delay * 2, REOPEN_MAX_MS);
      };
      source.onmessage = (message: MessageEvent<string>) => {
        if (isRelevant(message.data, incidentId.current)) refresh();
      };
      // Too far behind to replay: reload everything.
      source.addEventListener('reset', refresh);
      // The page was rendered before the stream opened, so anything committed in
      // between would never arrive. One read once the stream is ready closes
      // that gap; the stream delivers everything after its boundary.
      source.addEventListener('ready', refresh);
    };
    open();
    return () => {
      clearTimeout(timer);
      clearTimeout(reopen);
      source.close();
    };
  }, []);
  return (
    <span className="flex items-center gap-1.5 text-xs text-muted-foreground" role="status">
      <span className={`size-2 rounded-full ${connected ? 'bg-success' : 'bg-warning'}`} />
      {connected ? 'Live' : 'Reconnecting'}
    </span>
  );
}
