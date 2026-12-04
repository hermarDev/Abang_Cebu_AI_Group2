import { notFound, redirect } from "next/navigation";
import { loadProfile } from "@/lib/supabase/profile";

export const dynamic = "force-dynamic";

export default async function AdminSupportPage({
  searchParams,
}: {
  searchParams?: Promise<{ status?: string; ticket?: string }>;
}) {
  const { user, profile, profileError } = await loadProfile();
  if (!user) redirect("/login?next=%2Fadmin%2Fsupport");
  if (profileError || profile?.role !== "admin" || profile.is_suspended) notFound();

  const { status, ticket } = (await searchParams) ?? {};
  const query = new URLSearchParams();
  if (typeof ticket === "string") query.set("ticketId", ticket);
  if (typeof status === "string") query.set("status", status);
  redirect(query.size ? `/admin/reports?${query}` : "/admin/reports");
}
