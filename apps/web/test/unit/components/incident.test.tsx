import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CountUp } from '@/components/dashboard/count-up';
import { ConfidenceGauge } from '@/components/incident/confidence-gauge';
import { ExpiryCountdown } from '@/components/incident/expiry-countdown';
import { FlowStepper } from '@/components/incident/flow-stepper';
import { flowSteps } from '@/lib/investigation-flow';

function mount(element: React.ReactNode) {
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  act(() => root.render(element));
  return { container, unmount: () => act(() => root.unmount()) };
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('ConfidenceGauge', () => {
  it("shows the figure and says it is the model's own estimate", () => {
    const html = renderToStaticMarkup(<ConfidenceGauge confidence={0.72} />);
    expect(html).toContain('72%');
    expect(html).toContain("Confidence: 72% (model&#x27;s own estimate)");
  });

  // Negative: no confidence must never draw a filled ring or a number.
  it('draws no ring and no number without a confidence', () => {
    const html = renderToStaticMarkup(<ConfidenceGauge confidence={null} />);
    expect(html).toContain('—');
    expect(html).not.toContain('animate-gauge');
  });
});

describe('FlowStepper', () => {
  it('names every step and its state for screen readers', () => {
    const html = renderToStaticMarkup(<FlowStepper steps={flowSteps(undefined, undefined)} />);
    for (const label of ['AI analysis', 'Output checked', 'Policy check', 'Human approval', 'Verified']) {
      expect(html).toContain(label);
    }
    expect(html).toContain(': not started. ');
  });

  // Negative: reduced motion must stop the in-progress spinner too.
  it('stops the spinner under reduced motion', () => {
    const steps = flowSteps(undefined, undefined).map((step, index) =>
      index === 0 ? { ...step, state: 'active' as const } : step,
    );
    const html = renderToStaticMarkup(<FlowStepper steps={steps} />);
    expect(html).toContain('animate-spin motion-reduce:animate-none');
  });
});

describe('ExpiryCountdown', () => {
  it('counts down to the expiry once mounted', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-10-16T10:00:00.000Z'));
    const { container, unmount } = mount(<ExpiryCountdown expiresAt="2026-10-16T10:02:05.000Z" />);
    expect(container.textContent).toContain('2:05 left');
    await act(async () => vi.advanceTimersByTime(5000));
    expect(container.textContent).toContain('2:00 left');
    unmount();
  });

  it('says expired once the time has passed', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-10-16T10:05:00.000Z'));
    const { container, unmount } = mount(<ExpiryCountdown expiresAt="2026-10-16T10:00:00.000Z" />);
    expect(container.textContent).toContain('expired');
    unmount();
  });

  it('renders nothing without an expiry', () => {
    expect(renderToStaticMarkup(<ExpiryCountdown expiresAt={null} />)).toBe('');
  });
});

describe('CountUp', () => {
  // The server and a no-JavaScript reader see the real number, never zero.
  it('renders the final value before any animation', () => {
    expect(renderToStaticMarkup(<CountUp value={19} />)).toContain('>19<');
  });

  // Negative: a refresh to zero, or with reduced motion, skips the animation
  // and must not leave the previous number on screen.
  it.each([
    ['drops to zero', false, 0],
    ['changes with reduced motion', true, 4],
  ])('shows the new value when it %s', (_label, reduced, next) => {
    vi.stubGlobal('matchMedia', () => ({ matches: reduced }));
    vi.stubGlobal('requestAnimationFrame', () => 0);
    const container = document.createElement('div');
    const root = createRoot(container);
    act(() => root.render(<CountUp value={7} />));
    act(() => root.render(<CountUp value={next} />));
    expect(container.textContent).toBe(String(next));
    act(() => root.unmount());
  });
});
