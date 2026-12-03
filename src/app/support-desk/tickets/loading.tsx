import { Skeleton } from "@/components/ui/Skeleton";
import { WorkspaceLoadingShell } from "@/components/dashboard/WorkspaceLoadingShell";

export default function SupportDeskTicketsLoading() {
  return (
    <WorkspaceLoadingShell workspaceLabel="AbangCebu · Customer Support" label="Loading support queue" activeNavIndex={1}>
      <div className="grid gap-5">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-14 w-full rounded-xl sm:w-80" />
        <div className="overflow-hidden rounded-xl border border-border bg-card">
          <div className="grid gap-3 border-b border-border p-4">
            <Skeleton className="h-11 w-full max-w-xl" />
            <Skeleton className="h-11 w-full" />
          </div>
          <div className="divide-y divide-border">
            {[0, 1, 2].map((index) => (
              <div key={index} className="grid gap-2 px-4 py-4">
                <Skeleton className="h-4 w-36" />
                <Skeleton className="h-5 w-64 max-w-full" />
                <Skeleton className="h-4 w-48 max-w-full" />
              </div>
            ))}
          </div>
        </div>
      </div>
    </WorkspaceLoadingShell>
  );
}
