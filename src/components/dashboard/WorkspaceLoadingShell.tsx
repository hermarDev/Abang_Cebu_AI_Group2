import type { ReactNode } from "react";
import { Skeleton } from "@/components/ui/Skeleton";

export interface WorkspaceLoadingShellProps {
  workspaceLabel: string;
  label: string;
  children: ReactNode;
  activeNavIndex?: number;
}

export function WorkspaceLoadingShell({
  workspaceLabel,
  label,
  children,
  activeNavIndex,
}: WorkspaceLoadingShellProps) {
  return (
    <main
      role="status"
      aria-busy="true"
      aria-live="polite"
      aria-label={label}
      className="flex h-dvh min-h-0 flex-col overflow-hidden bg-gradient-to-br from-action/5 via-background to-muted/70 pt-16 text-foreground"
    >
      <span className="sr-only">{label}…</span>
      {/* Top Navbar Skeleton Shell */}
      <header
        aria-hidden="true"
        className="fixed inset-x-0 top-0 z-40 border-b border-border/80 bg-background/90 shadow-sm backdrop-blur-lg"
      >
        <div className="mx-auto flex min-h-16 max-w-[1920px] items-center justify-between gap-2 px-3 sm:gap-3 sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <Skeleton className="h-7 w-28 rounded-lg sm:w-32" />
            <span className="hidden border-l border-border pl-3 text-sm font-semibold text-muted-foreground md:block">
              {workspaceLabel}
            </span>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <Skeleton className="size-9 rounded-full" />
            <Skeleton className="size-9 rounded-full" />
          </div>
        </div>
      </header>

      {/* Layout Grid: Sidebar + Content */}
      <div className="mx-auto grid min-h-0 w-full max-w-[1920px] flex-1 gap-4 overflow-hidden px-3 pt-4 pb-[calc(5rem+env(safe-area-inset-bottom))] sm:gap-5 sm:px-6 sm:pt-6 lg:grid-cols-[248px_minmax(0,1fr)] lg:gap-6 lg:px-8 lg:py-6">
        {/* Sidebar Skeleton Shell */}
        <aside aria-hidden="true" className="hidden min-h-0 lg:flex lg:flex-col">
          <div className="flex min-h-0 flex-1 flex-col space-y-4 overflow-y-auto overscroll-contain rounded-2xl border border-border bg-card p-2 shadow-sm sm:p-2.5">
            <div className="flex min-h-10 items-center justify-between px-2">
              <Skeleton className="h-3.5 w-24 rounded" />
              <Skeleton className="size-8 rounded-lg" />
            </div>
            <div className="space-y-2">
              <Skeleton className="h-3 w-16 rounded px-2" />
              {Array.from({ length: 5 }, (_, index) => (
                <Skeleton
                  key={index}
                  data-skeleton={activeNavIndex === index ? "active-nav" : undefined}
                  className={`h-10 w-full rounded-xl ${activeNavIndex === index ? "bg-action/15" : ""}`}
                />
              ))}
            </div>
            <div className="space-y-2">
              <Skeleton className="h-3 w-16 rounded px-2" />
              {Array.from({ length: 3 }, (_, index) => (
                <Skeleton key={index + 5} className="h-10 w-full rounded-xl" />
              ))}
            </div>
          </div>
        </aside>

        {/* Main Content Area */}
        <div
          id="main-content"
          tabIndex={-1}
          role="region"
          aria-label="Workspace content"
          className="min-h-0 min-w-0 space-y-5 overflow-y-auto overscroll-contain sm:space-y-6"
        >
          {children}
        </div>
      </div>
    </main>
  );
}
