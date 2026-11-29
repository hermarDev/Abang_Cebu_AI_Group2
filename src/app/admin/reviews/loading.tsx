import { Skeleton } from "@/components/ui/Skeleton";
import { WorkspaceLoadingShell } from "@/components/dashboard/WorkspaceLoadingShell";

export default function AdminReviewsLoading() {
  return (
    <WorkspaceLoadingShell workspaceLabel="AbangCebu · Admin" label="Loading listing reviews" activeNavIndex={1}>
      <div className="space-y-5">
        <div className="space-y-2"><Skeleton className="h-8 w-56" /><Skeleton className="h-4 w-96 max-w-full" /></div>
        <section aria-label="Listing review queue" className="grid gap-4">
          <div className="flex flex-wrap gap-2">{[0, 1, 2, 3, 4].map((index) => <Skeleton key={index} className="h-9 w-28 rounded-lg" />)}</div>
          <div className="grid gap-3 sm:grid-cols-[1fr_13rem]"><Skeleton className="h-11 w-full rounded-lg" /><Skeleton className="h-11 w-full rounded-lg" /></div>
          <div className="grid gap-3">{[0, 1, 2].map((index) => <article key={index} className="grid gap-3 rounded-xl border border-border bg-card p-4"><div className="flex items-start gap-3"><Skeleton className="size-20 shrink-0 rounded-xl" /><div className="flex-1 space-y-2"><div className="flex flex-wrap gap-2"><Skeleton className="h-5 w-48" /><Skeleton className="h-5 w-24 rounded-full" /></div><Skeleton className="h-4 w-64 max-w-full" /><Skeleton className="h-4 w-40" /></div></div><div className="grid gap-2 sm:grid-cols-2"><Skeleton className="h-4 w-32" /><Skeleton className="h-4 w-40" /><Skeleton className="h-4 w-36" /></div><div className="flex flex-wrap gap-2 border-t border-border/60 pt-3"><Skeleton className="h-9 w-32 rounded-lg" /><Skeleton className="h-9 w-24 rounded-lg" /><Skeleton className="h-9 w-24 rounded-lg" /></div></article>)}</div>
        </section>
      </div>
    </WorkspaceLoadingShell>
  );
}
