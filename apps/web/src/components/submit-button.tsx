'use client';

// Disabled while its form's action runs, whichever button started it: a second
// click on Approve, Reject or Investigate would reach the API after the first
// and come back as an error.

import type { ComponentProps } from 'react';
import { useFormStatus } from 'react-dom';
import { Button } from '@/components/ui/button';

export function SubmitButton(props: ComponentProps<typeof Button>) {
  const { pending } = useFormStatus();
  return <Button {...props} type="submit" disabled={pending} />;
}
