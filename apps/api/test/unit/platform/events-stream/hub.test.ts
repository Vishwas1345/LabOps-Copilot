import { afterEach, describe, expect, it, vi } from 'vitest';
import { currentBoundary, readFeed } from '../../../../src/platform/events-stream/feed.js';
import type { FeedBatch } from '../../../../src/platform/events-stream/hub.js';
import { FeedHub } from '../../../../src/platform/events-stream/hub.js';

vi.mock('../../../../src/platform/events-stream/feed.js', () => ({
  currentBoundary: vi.fn(),
  readFeed: vi.fn(),
}));

const boundary = vi.mocked(currentBoundary);
const feed = vi.mocked(readFeed);

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
}

// The poll timer is not under test; each test drives poll() by hand.
const poll = (hub: FeedHub) => (hub as unknown as { poll: () => Promise<void> }).poll();
const event = (seq: string) => ({ seq }) as unknown as Awaited<ReturnType<typeof readFeed>>[number];

afterEach(() => vi.resetAllMocks());

describe('FeedHub', () => {
  // Negative: a poll still reading when the last viewer left must not write
  // its stale boundary back, or hand old events to the next viewer.
  it('drops a poll that outlived a stop and restart', async () => {
    const hub = new FeedHub(60_000);
    const pending = deferred<Awaited<ReturnType<typeof readFeed>>>();
    boundary.mockResolvedValueOnce('10').mockResolvedValueOnce('20').mockResolvedValueOnce('30');
    feed.mockReturnValueOnce(pending.promise);

    const a = await hub.subscribe(() => undefined);
    const inFlight = poll(hub);
    await vi.waitFor(() => expect(feed).toHaveBeenCalledTimes(1));
    a.unsubscribe();
    const seen: FeedBatch[] = [];
    const b = await hub.subscribe((batch) => seen.push(batch));
    pending.resolve([event('15')]);
    await inFlight;

    expect(b.boundary).toBe('30');
    expect(seen).toEqual([]);
    boundary.mockResolvedValueOnce('40');
    feed.mockResolvedValueOnce([]);
    await poll(hub);
    expect(feed).toHaveBeenLastCalledWith('30', '40', expect.any(Number));
    b.unsubscribe();
  });

  // Negative: two first viewers at once must share one starting boundary, or
  // the one told the lower boundary never receives the events in between.
  it('gives simultaneous first subscribers the boundary the hub polls from', async () => {
    const hub = new FeedHub(60_000);
    const first = deferred<string>();
    const second = deferred<string>();
    boundary.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);

    const subscribing = [hub.subscribe(() => undefined), hub.subscribe(() => undefined)];
    first.resolve('10');
    second.resolve('12');
    const [a, b] = await Promise.all(subscribing);

    boundary.mockResolvedValueOnce('20');
    feed.mockResolvedValueOnce([]);
    await poll(hub);
    expect(feed).toHaveBeenLastCalledWith(a.boundary, '20', expect.any(Number));
    expect(b.boundary).toBe(a.boundary);
    a.unsubscribe();
    b.unsubscribe();
  });
});
