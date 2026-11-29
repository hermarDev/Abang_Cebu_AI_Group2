import { Skeleton } from "@/components/ui/Skeleton";
import { WorkspaceLoadingShell } from "@/components/dashboard/WorkspaceLoadingShell";

export default function AdminSupportLoading() {
  return (
    <WorkspaceLoadingShell workspaceLabel="AbangCebu · Admin" label="Loading support tickets">
      <div className="space-y-4 max-w-7xl mx-auto">
        <Skeleton className="h-8 w-56" />
        <Skeleton className="h-4 w-80" />
        <div className="flex flex-wrap gap-2 pt-2">
          {[0, 1, 2, 3, 4].map((i) => (
            <Skeleton key={i} className="h-11 w-24" />
          ))}
        </div>
        <div className="grid gap-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-32 w-full" />
          ))}
        </div>
      </div>
    </WorkspaceLoadingShell>
  );
}
