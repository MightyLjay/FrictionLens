'use client';

import { Store } from 'lucide-react';
import { useActionState } from 'react';
import { SubmitButton } from '@/components/client';
import { FormMessage } from '@/components/ui/field';
import type { ActionState } from '@/lib/actions';

/** One click adds the bundled demo shop, for people trying FrictionLens without a site of their own. */
export function DemoShopButton({ action }: { action: (prev: ActionState, formData: FormData) => Promise<ActionState> }) {
  const [state, formAction] = useActionState(action, null);
  return (
    <form action={formAction} className="grid gap-2">
      <div>
        <SubmitButton variant="outline" pendingText="Adding the demo shop…">
          <Store aria-hidden /> Use the demo shop
        </SubmitButton>
      </div>
      <FormMessage state={state} />
    </form>
  );
}
