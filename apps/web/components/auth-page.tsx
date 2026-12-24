import Image from 'next/image';
import Link from 'next/link';
import type { ReactNode } from 'react';

export function AuthPage({ children }: { children: ReactNode }) {
  return (
    <main className="grid min-h-svh lg:grid-cols-2">
      <div className="flex flex-col gap-4 p-6 md:p-10">
        <div className="flex justify-center gap-2 md:justify-start">
          {/* Home is auth-gated: prefetching it while signed out caches the
              sign-in redirect in the client router and breaks navigation after
              a successful login. */}
          <Link href="/" prefetch={false} className="flex items-center gap-2 font-medium">
            <Image
              src="/brand/aya-logo.svg"
              alt="Aya"
              width={176}
              height={56}
              className="h-11 w-auto"
            />
          </Link>
        </div>
        <div className="flex flex-1 items-center justify-center">
          <div className="w-full max-w-sm">{children}</div>
        </div>
        <p className="text-center text-xs text-muted-foreground md:text-left">
          AI staff augmentation, without the busywork.
        </p>
      </div>
      <aside className="relative hidden overflow-hidden bg-[#0B0B0F] lg:flex lg:flex-col lg:justify-between lg:p-10">
        <div className="flex items-center gap-2 text-sm font-medium text-[#F5F5F4]/80">
          <span aria-hidden className="size-1.5 rounded-full bg-[#34D399]" />
          AI staff augmentation
        </div>
        <div className="flex flex-1 flex-col items-center justify-center gap-8 py-10">
          <Image
            src="/brand/aya-logo-stacked-dark.svg"
            alt=""
            width={896}
            height={352}
            className="h-56 w-auto"
          />
          <div className="max-w-sm text-center">
            <p className="text-balance text-lg font-medium text-[#F5F5F4]">
              Find the right people. Staff the right projects.
            </p>
            <p className="mt-2 text-sm leading-relaxed text-[#F5F5F4]/60">
              Roster, utilization, contracts, and alerts in one calm workspace.
            </p>
          </div>
        </div>
        <p className="text-xs text-[#F5F5F4]/40">Aya · AI staff augmentation</p>
      </aside>
    </main>
  );
}
