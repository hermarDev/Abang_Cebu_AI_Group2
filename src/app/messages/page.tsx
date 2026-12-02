import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { redirect } from "next/navigation";
import type { RentalResult } from "@/contracts/preview";
import { loadProfile } from "@/lib/supabase/profile";
import { signProfileAvatar } from "@/lib/profile-avatar";
import { createPublicClient } from "@/lib/supabase/server";
import { MessagingInbox } from "@/features/messages/MessagingInbox";
import { loadPublicRentals } from "@/server/rentals/public-rentals";
import { uuidPattern } from "@/server/role-access";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Messages — AbangCebu", description: "Your conversations with landlords." };

export default async function MessagesPage(props: { searchParams?: Promise<{ thread?: string | string[]; listing?: string | string[] }> }): Promise<React.JSX.Element>;
export default async function MessagesPage(): Promise<React.JSX.Element>;
export default async function MessagesPage(props?: { searchParams?: Promise<{ thread?: string | string[]; listing?: string | string[] }> }): Promise<React.JSX.Element> {
  const searchParams = props?.searchParams;
  const { user, profile } = await loadProfile();
  if (!user) {
    const sp = await searchParams;
    const listing = sp?.listing;
    const next = typeof listing === "string" ? `/messages?listing=${encodeURIComponent(listing)}` : "/messages";
    redirect(`/login?next=${encodeURIComponent(next)}`);
  }
  if (!profile || profile.is_suspended) redirect("/login");
  if (profile.role === "landlord") redirect("/landlord/messages");
  if (profile.role === "admin") redirect("/admin/dashboard");
  if (profile.role === "verification_officer") redirect("/verification/dashboard");
  if (profile.role === "customer_support") redirect("/support-desk/dashboard");
  const avatarUrlPromise = profile.avatar_url ? signProfileAvatar(user.id, profile.avatar_url) : null;
  const sp = await searchParams;
  const thread = sp?.thread;
  const listing = sp?.listing;
  const initialThreadId = typeof thread === "string" ? thread : null;
  const initialListingId = typeof listing === "string" ? listing : null;
  let initialListing: RentalResult | null = null;
  if (initialListingId && uuidPattern.test(initialListingId)) {
    try {
      const client = createPublicClient();
      if (client) {
        const result = await loadPublicRentals(client, initialListingId);
        if (result.status === "ok") initialListing = result.rentals[0] ?? null;
      }
    } catch {
      // The inbox can retry the public lookup on the client.
    }
  }
  const avatarUrl = await avatarUrlPromise;
  const link = "inline-flex min-h-11 items-center gap-2 rounded-lg px-2 text-sm font-medium text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

  return <main className="flex h-[100dvh] flex-col bg-background text-foreground">
    <header className="hidden sm:flex min-h-14 items-center justify-between border-b border-border bg-card px-3 sm:px-6">
      <div className="flex flex-1 items-center justify-start">
        <Link href="/" className={link}><ArrowLeft size={18} aria-hidden="true" />Back to map</Link>
      </div>
      <h1 className="text-base font-semibold text-foreground">Messages</h1>
      <div className="flex flex-1 items-center justify-end" aria-hidden="true" />
    </header>
    <div className="min-h-0 flex-1 p-0 sm:p-4 lg:p-6"><MessagingInbox userId={user.id} userRole="renter" userName={profile.full_name?.trim() || "You"} userAvatarUrl={avatarUrl} initialThreadId={initialThreadId} initialListingId={initialListingId} initialListing={initialListing} /></div>
  </main>;
}
