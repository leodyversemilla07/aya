import { Suspense } from 'react';
import { DevelopersPage } from '@/components/management/developers-page';

export default function Page() {
  return (
    <Suspense>
      <DevelopersPage />
    </Suspense>
  );
}
