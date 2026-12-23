import { Suspense } from 'react';
import { ClientsPage } from '@/components/management/clients-page';

export default function Page() {
  return (
    <Suspense>
      <ClientsPage />
    </Suspense>
  );
}
