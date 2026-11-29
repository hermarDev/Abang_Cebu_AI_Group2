import { Skeleton } from "@/components/ui/Skeleton";
import { WorkspaceLoadingShell } from "@/components/dashboard/WorkspaceLoadingShell";

export default function VerificationQueueLoading() {
  return (
    <WorkspaceLoadingShell workspaceLabel="AbangCebu · Field Verification" label="Loading verification queue" activeNavIndex={1}>
      <div className="space-y-5">
        <div className="space-y-2">
          <Skeleton className="h-8 w-56" />
          <Skeleton className="h-4 w-96 max-w-full" />
        </div>
        <section aria-label="Verification queue" className="grid gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-2">
              {[0, 1, 2, 3].map((index) => <Skeleton key={index} className="h-9 w-24 rounded-lg" />)}
            </div>
            <Skeleton className="h-11 w-full rounded-lg sm:w-72" />
          </div>
          <div className="grid gap-3">
            {[0, 1, 2].map((index) => (
              <article key={index} className="grid gap-3 rounded-xl border border-border bg-card p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="space-y-2">
                    <Skeleton className="h-5 w-52 max-w-full" />
                    <div className="flex flex-wrap gap-2">
                      <Skeleton className="h-5 w-24 rounded-full" />
                      <Skeleton className="h-5 w-32 rounded-full" />
                    </div>
                  </div>
                  <Skeleton className="h-8 w-28 rounded-lg" />
                </div>
                <Skeleton className="h-3 w-72 max-w-full" />
                <div className="flex flex-wrap gap-2">
                  <Skeleton className="h-9 w-32 rounded-lg" />
                  <Skeleton className="h-9 w-28 rounded-lg" />
                </div>
              </article>
            ))}
          </div>
        </section>
      </div>
    </WorkspaceLoadingShell>
  );
}
