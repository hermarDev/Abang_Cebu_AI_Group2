import { Skeleton } from "@/components/ui/Skeleton";
import { WorkspaceLoadingShell } from "@/components/dashboard/WorkspaceLoadingShell";

export default function AdminReportsLoading() {
  return (
    <WorkspaceLoadingShell workspaceLabel="AbangCebu · Admin" label="Loading reports" activeNavIndex={3}>
      <div className="space-y-5">
        <div className="space-y-2"><Skeleton className="h-8 w-48" /><Skeleton className="h-4 w-80 max-w-full" /></div>
        <section aria-label="Abuse reports" className="grid gap-4">
          <div className="flex flex-wrap gap-2">{[0, 1, 2, 3].map((index) => <Skeleton key={index} className="h-9 w-24 rounded-lg" />)}</div>
          <ul className="m-0 grid list-none gap-3 p-0">{[0, 1, 2].map((index) => <li key={index} className="grid gap-3 rounded-xl border border-border bg-card p-4"><div className="flex flex-wrap items-center gap-2"><Skeleton className="h-5 w-28 rounded-full" /><Skeleton className="h-5 w-20 rounded-full" /><Skeleton className="h-4 w-40" /></div><Skeleton className="h-4 w-64 max-w-full" /><Skeleton className="h-4 w-full" /><Skeleton className="h-4 w-4/5" /><div className="flex gap-2"><Skeleton className="h-9 w-28 rounded-lg" /><Skeleton className="h-9 w-20 rounded-lg" /></div></li>)}</ul>
        </section>
      </div>
    </WorkspaceLoadingShell>
  );
}
