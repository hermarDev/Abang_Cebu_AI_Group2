import { WorkspaceLoadingShell } from "@/components/dashboard/WorkspaceLoadingShell";
import { ListPropertySkeleton } from "./ListPropertySkeleton";

export default function ListPropertyLoading() {
  return (
    <WorkspaceLoadingShell workspaceLabel="Landlord workspace" label="Loading property listing form" activeNavIndex={2}>
      <div className="min-w-0 space-y-5 sm:space-y-6">
        <ListPropertySkeleton />
      </div>
    </WorkspaceLoadingShell>
  );
}
