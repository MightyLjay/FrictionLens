import { SearchX } from 'lucide-react';
import Link from 'next/link';
import { EmptyState } from '@/components/common';
import { Button } from '@/components/ui/button';

/** A missing site, run or finding inside the dashboard keeps the sidebar and header. */
export default function DashboardNotFound() {
  return (
    <div className="py-10">
      <title>Not found · FrictionLens</title>
      <h1 className="sr-only">Not found</h1>
      <EmptyState
        icon={SearchX}
        title="We could not find that"
        action={
          <Button asChild>
            <Link href="/app">All sites</Link>
          </Button>
        }
      >
        It may have been deleted, or it belongs to a team you are not part of. If you belong to more than one organization, switch organizations in the sidebar and try again.
      </EmptyState>
    </div>
  );
}
