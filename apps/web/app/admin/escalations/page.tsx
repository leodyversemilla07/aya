import { Suspense } from 'react';
import { EscalationsPage } from '@/components/admin/escalations-page';

export default function Page() {
  return (
    <Suspense>
      <EscalationsPage />
    </Suspense>
  );
}
