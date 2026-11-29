import { Skeleton } from "@/components/ui/Skeleton";
import { WorkspaceLoadingShell } from "@/components/dashboard/WorkspaceLoadingShell";

export default function SupportDeskDashboardLoading() {
  return (
    <WorkspaceLoadingShell workspaceLabel="AbangCebu · Customer Support" label="Loading support desk" activeNavIndex={0}>
      <div className="space-y-5">
        <div className="space-y-2"><Skeleton className="h-8 w-64 max-w-full" /><Skeleton className="h-4 w-96 max-w-full" /></div>
        <section aria-label="Support ticket statistics" className="rounded-3xl border border-border bg-card p-5 shadow-sm sm:p-7">
          <div className="space-y-2 border-b border-border/80 pb-5"><Skeleton className="h-6 w-44" /><Skeleton className="h-4 w-56" /></div>
          <div className="grid gap-3.5 py-6 sm:grid-cols-2 xl:grid-cols-4">
            {[0, 1, 2, 3].map((index) => <div key={index} className="grid gap-3 rounded-2xl border border-border bg-card p-4"><Skeleton className="size-10 rounded-xl" /><Skeleton className="h-4 w-32" /><Skeleton className="h-8 w-16" /><Skeleton className="h-3 w-40 max-w-full" /></div>)}
          </div>
          <div className="grid gap-3 rounded-2xl border border-border/90 bg-muted/20 p-4">
            <div className="flex items-center justify-between border-b border-border/70 pb-3"><Skeleton className="h-5 w-40" /><Skeleton className="h-4 w-16" /></div>
            {[0, 1, 2].map((index) => <div key={index} className="flex items-center gap-3 border-b border-border/60 py-3 last:border-0"><Skeleton className="size-9 rounded-lg" /><div className="flex-1 space-y-2"><Skeleton className="h-4 w-48 max-w-full" /><Skeleton className="h-3 w-64 max-w-full" /></div></div>)}
          </div>
        </section>
        <section className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-5 sm:flex-row sm:items-center sm:justify-between"><div className="space-y-2"><Skeleton className="h-5 w-48" /><Skeleton className="h-4 w-72 max-w-full" /></div><Skeleton className="h-11 w-36 rounded-xl" /></section>
      </div>
    </WorkspaceLoadingShell>
  );
}
