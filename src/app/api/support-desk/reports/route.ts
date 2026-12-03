import {
  jsonError,
  jsonOk,
  pageParams,
  requireActiveSupportOrAdmin,
  supportDeskRpc,
} from "@/server/support-desk-access";

const VALID_STATUSES = ["open", "in_review", "escalated", "resolved", "dismissed", "all"];

export async function GET(request: Request) {
  const session = await requireActiveSupportOrAdmin(request);
  if ("response" in session && session.response) return session.response;

  const params = new URL(request.url).searchParams;
  const status = params.get("status");
  const page = pageParams(params);
  if (!page || (status !== null && !VALID_STATUSES.includes(status))) {
    return jsonError("Invalid report filter.", 400);
  }

  const { data, error } = await supportDeskRpc(session.supabase, "support_desk_list_abuse_reports", {
    p_status: status,
    p_limit: page.limit,
    p_offset: page.offset,
  });

  if (error?.code === "42501") {
    return jsonError("Support workspace access is restricted to active customer support staff and administrators.", 403);
  }
  if (error) {
    return jsonError("Abuse reports could not be loaded. Please retry.", 503);
  }

  return jsonOk({ reports: Array.isArray(data) ? data : [] });
}
