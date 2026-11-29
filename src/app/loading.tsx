import { Skeleton } from "@/components/ui/Skeleton";

export default function RootLoading() {
  return (
    <main role="status" aria-busy="true" aria-live="polite" aria-label="Loading page" className="grid min-h-[100dvh] place-items-center bg-background">
      <span className="sr-only">Loading page…</span>
      <Skeleton className="h-5 w-40" />
    </main>
  );
}
