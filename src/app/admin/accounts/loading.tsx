import { Skeleton } from "@/components/ui/Skeleton";
import { WorkspaceLoadingShell } from "@/components/dashboard/WorkspaceLoadingShell";

export default function AdminAccountsLoading() {
  return (
    <WorkspaceLoadingShell workspaceLabel="AbangCebu · Admin" label="Loading accounts" activeNavIndex={2}>
      <div className="space-y-5">
        <div className="space-y-2"><Skeleton className="h-8 w-48" /><Skeleton className="h-4 w-80 max-w-full" /></div>
        <section aria-label="Account management" className="grid gap-4">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="grid w-full grid-cols-2 gap-2.5 sm:grid-cols-4 lg:flex-1">
              {[0, 1, 2, 3].map((index) => <Skeleton key={index} className="h-11 w-full rounded-lg" />)}
            </div>
            <Skeleton className="h-11 w-full rounded-lg sm:w-48" />
          </div>
          <ul className="m-0 grid list-none gap-3 p-0">
            {[0, 1, 2].map((index) => <li key={index} className="grid gap-3 rounded-xl border border-border bg-card p-4 sm:flex sm:items-center sm:justify-between"><div className="flex min-w-0 flex-1 items-center gap-3"><Skeleton className="size-10 shrink-0 rounded-full" /><div className="flex-1 space-y-2"><Skeleton className="h-4 w-48" /><div className="flex flex-wrap gap-2"><Skeleton className="h-5 w-24 rounded-full" /><Skeleton className="h-5 w-20 rounded-full" /><Skeleton className="h-4 w-36" /></div></div></div><div className="flex gap-2 border-t border-border/60 pt-2 sm:border-0 sm:pt-0"><Skeleton className="h-9 w-28 rounded-lg" /><Skeleton className="h-9 w-32 rounded-lg" /></div></li>)}
          </ul>
        </section>
      </div>
    </WorkspaceLoadingShell>
  );
}
