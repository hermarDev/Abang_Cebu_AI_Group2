import { Skeleton } from "@/components/ui/Skeleton";
import { WorkspaceLoadingShell } from "@/components/dashboard/WorkspaceLoadingShell";

export default function LandlordDashboardLoading() {
  return (
    <WorkspaceLoadingShell workspaceLabel="Landlord workspace" label="Loading landlord dashboard" activeNavIndex={0}>
      <div className="min-w-0 space-y-5 sm:space-y-6">
        {/* Welcome card */}
        <div className="rounded-2xl border border-border bg-card p-4 shadow-xs sm:p-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-2">
              <Skeleton className="h-8 w-60 rounded-xl" />
              <Skeleton className="h-4 w-80 rounded-lg" />
            </div>
            <Skeleton className="h-11 w-36 rounded-xl" />
          </div>
        </div>

        {/* 4 KPI overview cards */}
        <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
          {Array.from({ length: 4 }, (_, i) => (
            <div key={i} className="rounded-2xl border border-border bg-card p-4 shadow-xs sm:p-5">
              <Skeleton className="size-10 rounded-xl" />
              <Skeleton className="mt-3 h-4 w-24 rounded" />
              <Skeleton className="mt-1 h-8 w-16 rounded" />
              <Skeleton className="mt-1 h-3 w-32 rounded" />
            </div>
          ))}
        </div>

        {/* Portfolio section */}
        <div className="space-y-3">
          <div className="flex items-end justify-between gap-3">
            <div className="space-y-1">
              <Skeleton className="h-3 w-28 rounded" />
              <Skeleton className="h-6 w-36 rounded" />
            </div>
            <Skeleton className="h-4 w-28 rounded" />
          </div>
          <div className="rounded-2xl border border-border bg-card p-4 shadow-xs sm:p-5">
            <div className="flex items-center gap-3">
              <Skeleton className="size-12 rounded-xl" />
              <div className="flex-1 space-y-2">
                <Skeleton className="h-5 w-48 rounded" />
                <Skeleton className="h-4 w-64 rounded" />
              </div>
            </div>
          </div>
        </div>
      </div>
    </WorkspaceLoadingShell>
  );
}
