import Link from 'next/link';
import type { ReactNode } from 'react';
import { cheapestPlanWith, getPlanLimits, type PlanFeature } from '@fl/shared';
import { Notice } from '@/components/common';
import { Button } from '@/components/ui/button';

/** Shown in place of a section the organization's plan does not include. */
export function UpgradeNotice({ feature, children }: { feature: PlanFeature; children?: ReactNode }) {
  const plan = getPlanLimits(cheapestPlanWith(feature));
  return (
    <Notice
      tone="info"
      title={`Available from the ${plan.name} plan ($${plan.priceMonthlyUsd}/month)`}
      action={
        <Button asChild size="sm">
          <Link href="/app/settings/billing">See plans</Link>
        </Button>
      }
    >
      {children}
    </Notice>
  );
}

/** Explains why a form is read-only for Members. */
export function AdminOnlyNote() {
  return <p className="text-sm text-muted-foreground">Only owners and admins can change these settings.</p>;
}
