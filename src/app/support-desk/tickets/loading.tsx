import { Skeleton } from "@/components/ui/Skeleton";
import { WorkspaceLoadingShell } from "@/components/dashboard/WorkspaceLoadingShell";

export default function SupportDeskTicketsLoading() {
  return (
    <WorkspaceLoadingShell workspaceLabel="AbangCebu · Customer Support" label="Loading support tickets" activeNavIndex={1}>
      <div className="space-y-5">
        <div className="space-y-2"><Skeleton className="h-8 w-64 max-w-full" /><Skeleton className="h-4 w-96 max-w-full" /></div>
        <section aria-label="Support desk queue" className="grid gap-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap gap-2">{[0, 1, 2, 3, 4].map((index) => <Skeleton key={index} className="h-9 w-24 rounded-lg" />)}</div>
            <Skeleton className="h-11 w-full rounded-lg sm:w-80" />
          </div>
          <div className="grid gap-3">
            {[0, 1, 2].map((index) => <article key={index} className="grid gap-3 rounded-xl border border-border bg-card p-4"><div className="flex flex-wrap items-center gap-2"><Skeleton className="h-4 w-24" /><Skeleton className="h-5 w-20 rounded-full" /><Skeleton className="h-5 w-24 rounded-full" /></div><Skeleton className="h-5 w-64 max-w-full" /><div className="grid gap-2 sm:grid-cols-2"><Skeleton className="h-4 w-48 max-w-full" /><Skeleton className="h-4 w-48 max-w-full" /></div><Skeleton className="h-4 w-full" /><Skeleton className="h-4 w-4/5" /><div className="flex gap-2"><Skeleton className="h-9 w-28 rounded-lg" /><Skeleton className="h-9 w-28 rounded-lg" /></div></article>)}
          </div>
        </section>
      </div>
    </WorkspaceLoadingShell>
  );
}
