import { Skeleton } from "@/components/ui/Skeleton";
import { WorkspaceLoadingShell } from "@/components/dashboard/WorkspaceLoadingShell";

export default function SupportDeskDashboardLoading() {
  return (
    <WorkspaceLoadingShell workspaceLabel="AbangCebu · Customer Support" label="Loading support desk" activeNavIndex={0}>
      <div className="grid gap-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Skeleton className="h-8 w-56" />
          <Skeleton className="h-11 w-32" />
        </div>
        <section aria-label="Support overview">
          <Skeleton className="mb-3 h-6 w-40" />
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-5">
            {[0, 1, 2, 3, 4].map((index) => (
              <div key={index} className="grid gap-3 rounded-xl border border-border bg-card p-4">
                <Skeleton className="size-10 rounded-lg" />
                <Skeleton className="h-8 w-16" />
                <Skeleton className="h-4 w-32 max-w-full" />
              </div>
            ))}
          </div>
        </section>
        <section aria-label="Ticket attention queue" className="grid gap-3 rounded-xl border border-border bg-card p-4">
          <Skeleton className="h-6 w-40" />
          {[0, 1, 2].map((index) => <Skeleton key={index} className="h-14 w-full" />)}
        </section>
      </div>
    </WorkspaceLoadingShell>
  );
}
