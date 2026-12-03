import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Clock,
  Flag,
  ShieldAlert,
} from "lucide-react";
import { DashboardAttentionQueue } from "@/components/dashboard/DashboardAttentionQueue";
import { DashboardStatCard } from "@/components/dashboard/DashboardStatCard";
import { createClient } from "@/lib/supabase/server";
import { loadProfile } from "@/lib/supabase/profile";
import { supportDeskRpc } from "@/server/support-desk-access";
import { signProfileAvatar } from "@/lib/profile-avatar";
import { SupportDeskWorkspaceLayout } from "@/features/support-desk/SupportDeskWorkspaceLayout";

export const dynamic = "force-dynamic";

type SupportAttentionRow = {
  id: string;
  ticket_number?: string | null;
  subject: string;
  status: string;
  priority?: string | null;
  requester_name?: string | null;
  created_at?: string | null;
};

type CountResult = { count?: number | null; error?: unknown };

async function runAttentionQuery(supabase: Awaited<ReturnType<typeof createClient>>): Promise<{
  data: SupportAttentionRow[];
  error: unknown;
}> {
  try {
    const baseQuery = supabase
      .from("support_tickets")
      .select("id,ticket_number,subject,status,priority,requester_name,created_at")
      .in("status", ["open", "in_progress", "escalated"]);

    const orderedQuery =
      baseQuery && typeof (baseQuery as { order?: unknown }).order === "function"
        ? (baseQuery as { order: (col: string, opts: { ascending: boolean }) => unknown }).order("created_at", {
            ascending: false,
          })
        : baseQuery;

    const limitedQuery =
      orderedQuery && typeof (orderedQuery as { limit?: unknown }).limit === "function"
        ? (orderedQuery as { limit: (n: number) => unknown }).limit(5)
        : orderedQuery;

    const res = (await limitedQuery) as { data?: unknown; error?: unknown } | null;
    if (res?.error) return { data: [], error: res.error };
    const rows = Array.isArray(res?.data) ? (res.data as SupportAttentionRow[]) : [];
    return { data: rows.slice(0, 5), error: null };
  } catch (err) {
    return { data: [], error: err };
  }
}

async function countActiveReports(supabase: Awaited<ReturnType<typeof createClient>>): Promise<CountResult> {
  const limit = 100;
  const ids = new Set<string>();
  for (const status of ["open", "in_review"]) {
    for (let offset = 0; ; offset += limit) {
      const result = await supportDeskRpc(supabase, "support_desk_list_abuse_reports", {
        p_status: status, p_limit: limit, p_offset: offset,
      });
      if (result.error || !Array.isArray(result.data)) return { error: result.error ?? true };
      const previousSize = ids.size;
      for (const item of result.data) ids.add(item.id);
      if (result.data.length < limit || ids.size === previousSize) break;
    }
  }
  return { count: ids.size };
}

export default async function SupportDeskDashboardPage() {
  const { user, profile, profileError } = await loadProfile();
  if (!user) redirect("/login?next=%2Fsupport-desk%2Fdashboard");

  const supabase = await createClient();

  if (
    profileError ||
    !profile ||
    (profile.role !== "customer_support" && profile.role !== "admin") ||
    profile.is_suspended
  ) {
    notFound();
  }

  const avatarUrl = await signProfileAvatar(user.id, profile.avatar_url);

  const safeCount = async (promise: PromiseLike<CountResult>): Promise<CountResult> => {
    try {
      return await promise;
    } catch (err) {
      return { count: null, error: err };
    }
  };

  const [openRes, awaitingRes, escalatedRes, resolvedRes, reportsRes, attentionRes] = await Promise.all([
    safeCount(
      supabase
        .from("support_tickets")
        .select("id", { count: "exact", head: true })
        .in("status", ["open", "in_progress"]),
    ),
    safeCount(
      supabase
        .from("support_tickets")
        .select("id", { count: "exact", head: true })
        .eq("status", "awaiting_landlord"),
    ),
    safeCount(
      supabase
        .from("support_tickets")
        .select("id", { count: "exact", head: true })
        .eq("status", "escalated"),
    ),
    safeCount(
      supabase
        .from("support_tickets")
        .select("id", { count: "exact", head: true })
        .eq("status", "resolved"),
    ),
    safeCount(countActiveReports(supabase)),
    runAttentionQuery(supabase),
  ]);

  const hasCountError = Boolean(
    openRes.error || awaitingRes.error || escalatedRes.error || resolvedRes.error,
  );

  const openCount = openRes.error ? null : (openRes.count ?? 0);
  const awaitingCount = awaitingRes.error ? null : (awaitingRes.count ?? 0);
  const escalatedCount = escalatedRes.error ? null : (escalatedRes.count ?? 0);
  const resolvedCount = resolvedRes.error ? null : (resolvedRes.count ?? 0);

  const kpis = [
    {
      title: "Open / In Progress",
      count: openCount,
      href: "/support-desk/tickets?status=open",
      Icon: Clock,
      iconToneClassName: "bg-amber-500/10 text-amber-600 dark:text-amber-400",
      description: "Tickets needing triage or review",
    },
    {
      title: "Awaiting Landlord",
      count: awaitingCount,
      href: "/support-desk/tickets?status=awaiting_landlord",
      Icon: AlertCircle,
      iconToneClassName: "bg-sky-500/10 text-sky-600 dark:text-sky-400",
      description: "Inquiries forwarded to reported landlords for response",
    },
    {
      title: "Escalated to Admin",
      count: escalatedCount,
      href: "/support-desk/tickets?status=escalated",
      Icon: ShieldAlert,
      iconToneClassName: "bg-rose-500/10 text-rose-600 dark:text-rose-400",
      description: "Tickets with Admin for review",
    },
    {
      title: "Resolved",
      count: resolvedCount,
      href: "/support-desk/tickets?status=resolved",
      Icon: CheckCircle2,
      iconToneClassName: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
      description: "Settled and resolved tickets",
    },
    {
      title: "Open / In Review Abuse Reports",
      count: reportsRes.error ? null : (reportsRes.count ?? 0),
      href: "/support-desk/tickets?view=reports",
      Icon: Flag,
      iconToneClassName: "bg-action/10 text-action",
      description: "Reports needing support review",
    },
  ];

  const attentionItems = attentionRes.data.map((ticket) => {
    const isEscalated = ticket.status === "escalated";
    const statusLabel =
      ticket.status === "escalated"
        ? "Escalated"
        : ticket.status === "in_progress"
          ? "In progress"
          : "Open";
    const subtitle = [ticket.ticket_number, ticket.requester_name].filter(Boolean).join(" · ") || undefined;

    return {
      key: ticket.id,
      href: `/support-desk/tickets?status=${encodeURIComponent(ticket.status)}&ticketId=${encodeURIComponent(ticket.id)}`,
      title: ticket.subject,
      subtitle,
      badge: statusLabel,
      badgeToneClassName: isEscalated
        ? "bg-rose-500/20 text-rose-600 dark:text-rose-400"
        : "bg-amber-500/20 text-amber-600 dark:text-amber-400",
      icon: isEscalated ? <ShieldAlert size={18} aria-hidden="true" /> : <Clock size={18} aria-hidden="true" />,
      iconToneClassName: isEscalated
        ? "bg-rose-500/10 text-rose-600 dark:text-rose-400"
        : "bg-amber-500/10 text-amber-600 dark:text-amber-400",
    };
  });

  const greeting = profile.full_name?.trim()
    ? `Welcome back, ${profile.full_name.trim()}`
    : "Welcome back";

  return (
    <SupportDeskWorkspaceLayout
      userId={user.id}
      displayName={profile.full_name}
      avatarUrl={avatarUrl}
      title={greeting}
      subtitle="Track support tickets, landlord inquiries, and abuse reports."
      actions={
        <Link
          href="/support-desk/tickets"
          className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-lg bg-action px-4 text-sm font-medium text-action-foreground hover:bg-action-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          Open Queue <ArrowRight size={16} aria-hidden="true" />
        </Link>
      }
    >
      <div className="space-y-6">
        {hasCountError ? (
          <section role="alert" className="rounded-xl border border-destructive/40 bg-destructive/10 p-4 text-foreground">
            <p className="m-0">Could not load support ticket counts. Please try again.</p>
            <Link
              href="/support-desk/dashboard"
              className="inline-flex min-h-11 items-center font-semibold text-action underline"
            >
              Try again
            </Link>
          </section>
        ) : null}

        {Boolean(reportsRes.error) && (
          <p role="alert" className="m-0 rounded-lg border border-destructive/40 bg-destructive/10 p-4 text-sm">
            Could not load abuse report counts.
          </p>
        )}

        <section aria-labelledby="support-overview-heading">
          <h2 id="support-overview-heading" className="m-0 mb-3 text-xl font-semibold tracking-tight">Support overview</h2>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-5">
            {kpis.map(({ title, count, href, Icon, iconToneClassName, description }) => (
              <DashboardStatCard
                key={title}
                href={href}
                label={title}
                value={count}
                description={description}
                iconToneClassName={iconToneClassName}
                icon={<Icon size={20} aria-hidden="true" />}
              />
            ))}
          </div>
        </section>

        <section aria-label="Ticket attention queue">
          {attentionRes.error ? (
            <section role="alert" className="rounded-xl border border-destructive/40 bg-destructive/10 p-4 text-foreground">
              <p className="m-0">Could not load tickets requiring attention. Please try again.</p>
              <Link
                href="/support-desk/dashboard"
                className="inline-flex min-h-11 items-center font-semibold text-action underline"
              >
                Try again
              </Link>
            </section>
          ) : (
            <DashboardAttentionQueue
              title="Needs attention"
              action={{ href: "/support-desk/tickets", label: "View all" }}
              items={attentionItems}
              emptyMessage="No tickets need attention right now."
            />
          )}
        </section>

      </div>
    </SupportDeskWorkspaceLayout>
  );
}
