import { createAdminClient } from "@/lib/supabase/admin";
import { supportDeskRpc, validUuid } from "@/server/support-desk-access";

export type ListSupportDeskTicketsParams = {
  status?: string | null;
  category?: string | null;
  search?: string | null;
  ticketId?: string | null;
  limit: number;
  offset: number;
  cursorCreatedAt?: string | null;
  cursorId?: string | null;
};

/**
 * Shared loader for support-desk tickets used by both the API route and SSR page.
 */
export async function querySupportDeskTickets(
  supabase: unknown,
  params: ListSupportDeskTicketsParams,
) {
  const rpcArgs: Record<string, unknown> = {
    p_status: params.status ?? null,
    p_category: params.category ?? null,
    p_search: params.search ?? null,
    p_limit: params.limit,
    p_offset: params.offset,
    p_ticket_id: params.ticketId ?? null,
  };
  if (params.cursorCreatedAt != null && params.cursorId != null) {
    rpcArgs.p_cursor_created_at = params.cursorCreatedAt;
    rpcArgs.p_cursor_id = params.cursorId;
  }

  const { data, error } = await supportDeskRpc(supabase, "support_desk_list_tickets", rpcArgs);
  if (error || !Array.isArray(data)) {
    return { data, error };
  }

  const missingIds = data
    .filter(
      (row): row is Record<string, unknown> & { id: string } =>
        Boolean(
          row &&
            typeof row === "object" &&
            validUuid((row as { id?: unknown }).id) &&
            !(row as { ticketNumber?: unknown }).ticketNumber,
        ),
    )
    .map((row) => row.id);

  if (missingIds.length === 0) {
    return { data, error: null };
  }

  try {
    const admin = createAdminClient();
    const { data: ticketNums } = await admin
      .from("support_tickets")
      .select("id,ticket_number")
      .in("id", missingIds);
    if (Array.isArray(ticketNums) && ticketNums.length > 0) {
      const map = new Map<string, string>();
      for (const item of ticketNums) {
        if (typeof item?.id === "string" && typeof item?.ticket_number === "string" && item.ticket_number) {
          map.set(item.id, item.ticket_number);
        }
      }
      if (map.size > 0) {
        return {
          data: data.map((row) =>
            row && typeof row === "object" && typeof (row as { id?: unknown }).id === "string" && map.has((row as { id: string }).id)
              ? { ...(row as Record<string, unknown>), ticketNumber: map.get((row as { id: string }).id) }
              : row,
          ),
          error: null,
        };
      }
    }
  } catch {
    // Fall through with RPC rows if admin client is unavailable or fails
  }

  return { data, error: null };
}
