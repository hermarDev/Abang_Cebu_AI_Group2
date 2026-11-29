import { Skeleton } from "@/components/ui/Skeleton";
import { WorkspaceLoadingShell } from "@/components/dashboard/WorkspaceLoadingShell";

export function LandlordPropertiesSkeleton() {
  return (
    <div className="space-y-6">
      {/* Area 1: Page Header & Primary Action */}
      <div
        data-skeleton="header"
        className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between"
      >
        <div className="min-w-0 space-y-1.5">
          <Skeleton
            data-skeleton="header-title"
            className="h-8 w-44 rounded-xl"
          />
          <Skeleton
            data-skeleton="header-subtitle"
            className="h-4 w-64 rounded-lg"
          />
        </div>
        <Skeleton
          data-skeleton="header-action"
          className="h-11 w-32 shrink-0 self-start rounded-full sm:self-auto"
        />
      </div>

      {/* Area 2: Filter / Navigation Chips */}
      <div
        data-skeleton="filters"
        className="flex flex-wrap gap-2 border-b border-border/80 pb-4"
      >
        <Skeleton
          data-skeleton="filter-chip"
          className="h-9 w-16 rounded-full"
        />
        <Skeleton
          data-skeleton="filter-chip"
          className="h-9 w-24 rounded-full"
        />
        <Skeleton
          data-skeleton="filter-chip"
          className="h-9 w-28 rounded-full"
        />
      </div>

      {/* Area 3: List / Content Cards */}
      <div data-skeleton="cards-list" className="grid gap-3 sm:gap-4">
        {[1, 2].map((i) => (
          <article
            key={i}
            data-skeleton="property-card"
            className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-4 sm:flex-row sm:items-center sm:justify-between"
          >
            {/* Left thumbnail + info */}
            <div className="flex min-w-0 flex-1 items-start gap-3.5 sm:items-center">
              <Skeleton
                data-skeleton="card-thumbnail"
                className="size-20 shrink-0 rounded-xl"
              />

              <div className="min-w-0 flex-1 space-y-2">
                {/* Title + Status pill */}
                <div className="flex flex-wrap items-center gap-2">
                  <Skeleton
                    data-skeleton="card-title"
                    className="h-5 w-40 rounded-md"
                  />
                  <Skeleton
                    data-skeleton="card-status"
                    className="h-5 w-20 rounded-full"
                  />
                </div>

                {/* Address */}
                <Skeleton
                  data-skeleton="card-address"
                  className="h-4 w-48 rounded"
                />

                {/* Price and property type */}
                <div className="flex items-center gap-2">
                  <Skeleton
                    data-skeleton="card-price"
                    className="h-4 w-28 rounded"
                  />
                  <span className="text-muted-foreground/30">·</span>
                  <Skeleton className="h-4 w-16 rounded" />
                </div>
              </div>
            </div>

            {/* Right / bottom action buttons */}
            <div
              data-skeleton="card-actions"
              className="flex flex-wrap items-center gap-2 sm:shrink-0"
            >
              <Skeleton
                data-skeleton="card-action-btn"
                className="h-9 w-24 rounded-full"
              />
              <Skeleton
                data-skeleton="card-action-btn"
                className="h-9 w-20 rounded-full"
              />
              <Skeleton className="size-9 rounded-full" />
              <Skeleton className="size-9 rounded-full" />
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}

export default function LandlordPropertiesLoading() {
  return (
    <WorkspaceLoadingShell workspaceLabel="Landlord workspace" label="Loading properties" activeNavIndex={1}>
      <div className="min-w-0 space-y-5 sm:space-y-6">
        <LandlordPropertiesSkeleton />
      </div>
    </WorkspaceLoadingShell>
  );
}
