import { Skeleton } from "@/components/ui/Skeleton";

export function FinderMapLoading({ label }: { label: string }) {
  return (
    <main
      role="status"
      aria-busy="true"
      aria-live="polite"
      aria-label={label}
      className="relative h-[100dvh] min-h-[36rem] overflow-hidden bg-background text-foreground"
    >
      <span className="sr-only">{label}…</span>
      <div aria-hidden="true" className="absolute inset-0 bg-muted/40">
        <Skeleton className="absolute inset-0 rounded-none opacity-60" />
        <div className="absolute inset-0 opacity-30 [background-image:linear-gradient(35deg,transparent_48%,var(--border)_49%,var(--border)_50%,transparent_51%),linear-gradient(145deg,transparent_44%,var(--border)_45%,var(--border)_46%,transparent_47%)] [background-size:220px_180px,260px_220px]" />
      </div>

      <header aria-hidden="true" className="absolute left-2 top-2 z-20 flex w-[calc(100%-1rem)] items-center gap-2 rounded-[2rem] border border-border bg-card p-2 shadow-lg lg:left-4 lg:top-4 lg:w-[min(40rem,calc(100%-8rem))]">
        <Skeleton className="size-11 shrink-0 rounded-xl" />
        <Skeleton className="h-8 w-28 shrink-0 rounded-lg" />
        <Skeleton className="absolute left-0 right-0 top-full mt-2 h-11 rounded-full lg:static lg:ml-auto lg:min-w-0 lg:flex-1" />
      </header>
      <div aria-hidden="true" className="absolute right-4 top-4 z-20">
        <Skeleton className="h-11 w-24 rounded-full" />
      </div>

      <div aria-hidden="true" className="absolute left-2 right-2 top-36 z-10 grid grid-cols-2 overflow-hidden rounded-2xl border border-border bg-card shadow-lg lg:left-4 lg:right-auto lg:top-24 lg:w-[min(31.25rem,calc(100%-2rem))] lg:grid-cols-4">
        {[0, 1, 2, 3].map((index) => (
          <div key={index} className="space-y-2 border-r border-border p-3 last:border-r-0">
            <Skeleton className="h-2.5 w-12" />
            <Skeleton className="h-4 w-20 max-w-full" />
          </div>
        ))}
      </div>

      <aside aria-hidden="true" className="absolute inset-x-0 bottom-0 z-10 flex h-16 flex-col gap-3 overflow-hidden rounded-t-2xl border-t border-border bg-card px-4 pb-[env(safe-area-inset-bottom)] pt-2 shadow-2xl sm:h-20 sm:px-6 lg:bottom-5 lg:left-4 lg:right-auto lg:top-[13.5rem] lg:h-auto lg:max-h-[calc(100%-15rem)] lg:w-[22.5rem] lg:rounded-2xl lg:border lg:p-5">
        <div className="mx-auto h-1 w-10 rounded-full bg-muted-foreground/50 lg:hidden" />
        <div className="flex items-center justify-between gap-3">
          <div className="space-y-2">
            <Skeleton className="h-5 w-28" />
            <Skeleton className="hidden h-3 w-40 sm:block" />
          </div>
          <Skeleton className="size-8 rounded-full" />
        </div>
        <div className="hidden space-y-3 lg:grid">
          <div className="flex gap-2 border-b border-border pb-3">
            {[0, 1, 2, 3].map((index) => <Skeleton key={index} className="h-8 w-16 rounded-full" />)}
          </div>
          {[0, 1, 2].map((index) => (
            <div key={index} className="grid gap-2 rounded-xl border border-border p-3">
              <Skeleton className="h-4 w-40" />
              <Skeleton className="h-3 w-52 max-w-full" />
              <Skeleton className="h-3 w-32" />
            </div>
          ))}
        </div>
      </aside>
    </main>
  );
}
