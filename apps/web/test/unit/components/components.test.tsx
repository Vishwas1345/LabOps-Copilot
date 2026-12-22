import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { ErrorState } from '@/components/error-state';
import { StatusBadge } from '@/components/status-badge';
import { SubmitButton } from '@/components/submit-button';

const refresh = vi.fn();
let pathname = '/';
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh }),
  usePathname: () => pathname,
}));

describe('ui primitives', () => {
  it('render with merged classes', () => {
    const html = renderToStaticMarkup(
      <Card>
        <CardHeader>
          <CardTitle>t</CardTitle>
          <CardDescription>d</CardDescription>
        </CardHeader>
        <CardContent>
          <Alert variant="destructive">a</Alert>
          <Button size="sm" className="px-9">
            b
          </Button>
          <Badge variant="warning">w</Badge>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>h</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              <TableRow>
                <TableCell>c</TableCell>
              </TableRow>
            </TableBody>
          </Table>
        </CardContent>
      </Card>,
    );

    expect(html).toContain('role="alert"');
    // tailwind-merge: the caller's px-9 replaces the size's px-3.
    const button = /<button class="([^"]*)"/.exec(html)?.[1] ?? '';
    expect(button).toContain('px-9');
    expect(button).not.toContain('px-3');
  });
});

describe('StatusBadge', () => {
  it('shows the status in words with its colour', () => {
    const html = renderToStaticMarkup(<StatusBadge status="manual_review" />);

    expect(html).toContain('manual review');
    expect(html).toContain('bg-danger-bg');
  });
});

describe('ErrorState', () => {
  afterEach(() => refresh.mockClear());

  // Negative: reset() alone re-renders the failed server output, so a retry
  // must also fetch the page again.
  it('refetches the page when the operator tries again', async () => {
    const { createRoot } = await import('react-dom/client');
    const { act } = await import('react');
    const container = document.createElement('div');
    const root = createRoot(container);
    const reset = vi.fn();
    await act(async () => root.render(<ErrorState reset={reset} />));

    await act(async () => container.querySelector('button')?.click());

    expect(refresh).toHaveBeenCalledTimes(1);
    expect(reset).toHaveBeenCalledTimes(1);
    await act(async () => root.unmount());
  });
});

describe('SubmitButton', () => {
  // Negative: a second click while the decision is in flight must not submit.
  it('is disabled while its form action runs', async () => {
    const { createRoot } = await import('react-dom/client');
    const { act } = await import('react');
    const container = document.createElement('div');
    document.body.append(container);
    const root = createRoot(container);
    const action = vi.fn(() => new Promise<void>(() => {}));
    await act(async () =>
      root.render(
        <form action={action}>
          <SubmitButton>Approve</SubmitButton>
        </form>,
      ),
    );
    const button = container.querySelector('button')!;
    expect(button.disabled).toBe(false);

    await act(async () => button.click());

    expect(action).toHaveBeenCalledTimes(1);
    expect(button.disabled).toBe(true);
    await act(async () => root.unmount());
    container.remove();
  });

  // Negative: Reject must not go out while an Approve is in flight.
  it('disables every decision in the form while one is pending', async () => {
    const { createRoot } = await import('react-dom/client');
    const { act } = await import('react');
    const container = document.createElement('div');
    document.body.append(container);
    const root = createRoot(container);
    const approve = vi.fn(() => new Promise<void>(() => {}));
    const reject = vi.fn();
    await act(async () =>
      root.render(
        <form>
          <SubmitButton formAction={reject}>Reject</SubmitButton>
          <SubmitButton formAction={approve}>Approve</SubmitButton>
        </form>,
      ),
    );
    const [rejectButton, approveButton] = container.querySelectorAll('button');

    await act(async () => approveButton.click());

    expect(approve).toHaveBeenCalledTimes(1);
    expect(rejectButton.disabled).toBe(true);
    await act(async () => rejectButton.click());
    expect(reject).not.toHaveBeenCalled();
    await act(async () => root.unmount());
    container.remove();
  });
});

describe('LiveRefresh', () => {
  // A stand-in EventSource the test can push messages through.
  class FakeEventSource {
    static readonly CLOSED = 2;
    static opened: FakeEventSource[] = [];
    readyState = 0;
    onerror: (() => void) | null = null;
    onopen: (() => void) | null = null;
    onmessage: ((message: { data: string }) => void) | null = null;
    listeners: Record<string, () => void> = {};
    closed = false;
    constructor(readonly url: string) {
      FakeEventSource.opened.push(this);
    }
    addEventListener(name: string, listener: () => void) {
      this.listeners[name] = listener;
    }
    close() {
      this.closed = true;
    }
  }

  const send = (source: FakeEventSource, incidentId: string | null) =>
    source.onmessage?.({ data: JSON.stringify({ action: 'recovery.verified', incidentId }) });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    refresh.mockClear();
    FakeEventSource.opened = [];
    pathname = '/';
  });

  // The fix: navigation must not open a new stream (each orphaned one held
  // an API stream for about a minute). The filter follows the URL instead.
  it('keeps one stream across navigation while the filter follows the page', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('EventSource', FakeEventSource);
    const { createRoot } = await import('react-dom/client');
    const { act } = await import('react');
    const { LiveRefresh } = await import('@/components/live-refresh');
    const root = createRoot(document.createElement('div'));

    pathname = '/incidents/inc1';
    await act(async () => root.render(<LiveRefresh />));
    const [source] = FakeEventSource.opened;
    expect(source.url).toBe('/api/events/stream');
    await act(async () => {
      send(source, 'inc1');
      send(source, 'inc1');
      send(source, 'other');
      vi.advanceTimersByTime(400);
    });
    expect(refresh).toHaveBeenCalledTimes(1);

    // Navigate to another incident, then to the overview.
    pathname = '/incidents/inc2';
    await act(async () => root.render(<LiveRefresh />));
    await act(async () => {
      send(source, 'inc1');
      vi.advanceTimersByTime(400);
    });
    expect(refresh).toHaveBeenCalledTimes(1);
    await act(async () => {
      send(source, 'inc2');
      vi.advanceTimersByTime(400);
    });
    expect(refresh).toHaveBeenCalledTimes(2);

    pathname = '/';
    await act(async () => root.render(<LiveRefresh />));
    await act(async () => {
      send(source, 'anything');
      vi.advanceTimersByTime(400);
    });
    expect(refresh).toHaveBeenCalledTimes(3);
    expect(FakeEventSource.opened).toHaveLength(1);

    await act(async () => {
      source.listeners.reset();
      vi.advanceTimersByTime(400);
    });
    expect(refresh).toHaveBeenCalledTimes(4);

    await act(async () => root.unmount());
    expect(source.closed).toBe(true);
  });

  // Negative: work committed between the server render and the stream opening
  // must still reach the page, so the first ready triggers one read.
  it('reads the page once when the stream becomes ready', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('EventSource', FakeEventSource);
    const { createRoot } = await import('react-dom/client');
    const { act } = await import('react');
    const { LiveRefresh } = await import('@/components/live-refresh');
    const root = createRoot(document.createElement('div'));

    await act(async () => root.render(<LiveRefresh />));
    const [source] = FakeEventSource.opened;
    expect(refresh).not.toHaveBeenCalled();
    await act(async () => {
      source.listeners.ready();
      vi.advanceTimersByTime(400);
    });
    expect(refresh).toHaveBeenCalledTimes(1);

    await act(async () => root.unmount());
  });
  // A non-200 reply closes an EventSource for good, so the component must
  // re-check the session and reopen it; a dropped connection the browser is
  // retrying is left alone.
  it('refreshes and reopens a closed stream with a capped backoff', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('EventSource', FakeEventSource);
    const { createRoot } = await import('react-dom/client');
    const { act } = await import('react');
    const { LiveRefresh } = await import('@/components/live-refresh');
    const root = createRoot(document.createElement('div'));
    const latest = () => FakeEventSource.opened[FakeEventSource.opened.length - 1];
    // Closes the newest stream and returns how long until the next one opens.
    const closeAndTimeReopen = async () => {
      const before = FakeEventSource.opened.length;
      latest().readyState = FakeEventSource.CLOSED;
      await act(async () => latest().onerror?.());
      let waited = 0;
      while (FakeEventSource.opened.length === before && waited < 120_000) {
        await act(async () => vi.advanceTimersByTime(1000));
        waited += 1000;
      }
      return waited;
    };

    await act(async () => root.render(<LiveRefresh />));
    await act(async () => {
      latest().onerror?.();
      vi.advanceTimersByTime(120_000);
    });
    expect(FakeEventSource.opened).toHaveLength(1);
    expect(refresh).not.toHaveBeenCalled();

    const delays = [];
    for (let i = 0; i < 6; i += 1) delays.push(await closeAndTimeReopen());
    expect(delays).toEqual([5000, 10_000, 20_000, 40_000, 60_000, 60_000]);
    expect(refresh).toHaveBeenCalledTimes(6);

    // A successful open resets the backoff.
    await act(async () => latest().onopen?.());
    expect(await closeAndTimeReopen()).toBe(5000);

    await act(async () => root.unmount());
    expect(latest().closed).toBe(true);
  });
});
