import { notFound, redirect } from "next/navigation";
import { loadProfile } from "@/lib/supabase/profile";
import { createClient } from "@/lib/supabase/server";
import { signProfileAvatar } from "@/lib/profile-avatar";
import { querySupportDeskTickets } from "@/server/support-desk-tickets";
import { SupportDeskWorkspaceLayout } from "@/features/support-desk/SupportDeskWorkspaceLayout";
import { SupportDeskQueue, type SupportDeskTicket } from "@/features/support-desk/SupportDeskQueue";

export const dynamic = "force-dynamic";

const INITIAL_STATUS_VALUES = new Set([
  "open",
  "in_progress",
  "awaiting_landlord",
  "escalated",
  "resolved",
  "closed",
  "all",
]);

export default async function SupportDeskTicketsPage({
  searchParams,
}: {
  searchParams?: Promise<{ status?: string; view?: string; ticketId?: string; reportId?: string }>;
}) {
  const { status, view, ticketId, reportId } = (await searchParams) ?? {};
  const { user, profile, profileError } = await loadProfile();
  if (!user) redirect("/login?next=%2Fsupport-desk%2Ftickets");

  if (
    profileError ||
    !profile ||
    (profile.role !== "customer_support" && profile.role !== "admin") ||
    profile.is_suspended
  ) {
    notFound();
  }

  const initialStatus = status && INITIAL_STATUS_VALUES.has(status) ? status : "open";
  const supabase = await createClient();
  const [avatarUrl, initialResult] = await Promise.all([
    signProfileAvatar(user.id, profile.avatar_url),
    querySupportDeskTickets(supabase, {
      status: initialStatus,
      limit: 100,
      offset: 0,
    }).catch(() => ({ data: null, error: true })),
  ]);

  const initialLoaded = !initialResult.error && Array.isArray(initialResult.data);
  const initialTickets = initialLoaded ? (initialResult.data as SupportDeskTicket[]) : undefined;

  return (
    <SupportDeskWorkspaceLayout
      userId={user.id}
      displayName={profile.full_name}
      avatarUrl={avatarUrl}
      title="Support queue"
      subtitle="Review support tickets and abuse reports."
    >
      <SupportDeskQueue
        key={JSON.stringify([user.id, status, view, ticketId, reportId])}
        userId={user.id}
        initialStatus={initialStatus}
        initialTickets={initialTickets}
        initialLoaded={initialLoaded}
        initialView={view === "reports" || reportId ? "reports" : "tickets"}
        highlightTicketId={ticketId ?? null}
        highlightReportId={reportId ?? null}
      />
    </SupportDeskWorkspaceLayout>
  );
}
