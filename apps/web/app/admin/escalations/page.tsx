import { EscalationsPage } from '@/components/admin/escalations-page';
import { Suspense } from 'react';

export default function Page() {
  return (
    <Suspense>
      <EscalationsPage />
    </Suspense>
  );
}
