import { Skeleton } from "@/components/ui/Skeleton";
import { WorkspaceLoadingShell } from "@/components/dashboard/WorkspaceLoadingShell";

export default function AdminAuditLoading() {
  return (
    <WorkspaceLoadingShell workspaceLabel="AbangCebu · Admin" label="Loading audit log" activeNavIndex={4}>
      <div className="space-y-5">
        <div className="space-y-2"><Skeleton className="h-8 w-44" /><Skeleton className="h-4 w-72 max-w-full" /></div>
        <section aria-label="Audit log" className="grid gap-4">
          <Skeleton className="h-11 w-full rounded-lg sm:w-56" />
          <div className="grid gap-3">{[0, 1, 2].map((index) => <article key={index} className="grid gap-3 rounded-xl border border-border bg-card p-4"><div className="flex flex-wrap items-center gap-2"><Skeleton className="h-5 w-20 rounded-full" /><Skeleton className="h-4 w-32" /><Skeleton className="h-4 w-28" /></div><Skeleton className="h-4 w-72 max-w-full" /><Skeleton className="h-3 w-48" /></article>)}</div>
        </section>
      </div>
    </WorkspaceLoadingShell>
  );
}
