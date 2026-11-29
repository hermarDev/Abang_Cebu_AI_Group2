import { Skeleton } from "@/components/ui/Skeleton";

export type AuthLoadingMode = "sign-in" | "sign-up" | "reset" | "logout";

const fieldCounts: Record<Exclude<AuthLoadingMode, "logout">, number> = {
  "sign-in": 2,
  "sign-up": 5,
  reset: 2,
};

export function AuthLoading({ label, mode }: { label: string; mode: AuthLoadingMode }) {
  const compact = mode === "logout";

  return (
    <main
      role="status"
      aria-busy="true"
      aria-live="polite"
      aria-label={label}
      className="grid min-h-[100dvh] place-items-center bg-background px-4 py-8 text-foreground"
    >
      <span className="sr-only">{label}…</span>
      <section aria-hidden="true" className="w-full max-w-lg rounded-2xl border border-border bg-card p-6 text-card-foreground shadow-lg sm:p-8">
        <div className="space-y-3">
          <Skeleton className="h-7 w-56 max-w-full" />
          <Skeleton className="h-4 w-72 max-w-full" />
        </div>
        {compact ? (
          <div className="mt-6 flex justify-end gap-3">
            <Skeleton className="h-11 w-24 rounded-lg" />
            <Skeleton className="h-11 w-28 rounded-lg" />
          </div>
        ) : (
          <div className="mt-6 space-y-4">
            {Array.from({ length: fieldCounts[mode] }, (_, index) => (
              <div key={index} className="space-y-2">
                <Skeleton className="h-4 w-24" />
                <Skeleton className="h-11 w-full rounded-lg" />
              </div>
            ))}
            {mode === "sign-in" && <Skeleton className="h-4 w-32" />}
            <Skeleton className="h-11 w-full rounded-lg bg-action/20" />
          </div>
        )}
      </section>
    </main>
  );
}
