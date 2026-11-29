import { Skeleton } from "@/components/ui/Skeleton";
import { WorkspaceLoadingShell } from "@/components/dashboard/WorkspaceLoadingShell";

export default function VerificationMapLoading() {
  return (
    <WorkspaceLoadingShell workspaceLabel="AbangCebu · Field Verification" label="Loading verification map" activeNavIndex={2}>
      <div className="flex min-h-full flex-col gap-5">
        <div className="space-y-2">
          <Skeleton className="h-8 w-56" />
          <Skeleton className="h-4 w-80 max-w-full" />
        </div>
        <div className="grid flex-1 gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">
          <section aria-label="Pending properties map" className="relative min-h-[50dvh] overflow-hidden rounded-2xl border border-border lg:h-[70dvh]">
            <Skeleton className="absolute inset-0 size-full rounded-none" />
            <Skeleton className="absolute left-4 top-4 h-9 w-40 rounded-lg bg-card" />
          </section>
          <aside className="min-w-0 space-y-3 lg:max-h-[70dvh]">
            <Skeleton className="h-5 w-40" />
            <Skeleton className="h-11 w-36 rounded-lg" />
            {[0, 1, 2].map((index) => (
              <div key={index} className="grid gap-2 rounded-xl border border-border bg-card p-3">
                <Skeleton className="h-4 w-40" />
                <Skeleton className="h-3 w-52 max-w-full" />
                <Skeleton className="h-3 w-36" />
                <Skeleton className="h-8 w-32 rounded-lg" />
              </div>
            ))}
          </aside>
        </div>
      </div>
    </WorkspaceLoadingShell>
  );
}
