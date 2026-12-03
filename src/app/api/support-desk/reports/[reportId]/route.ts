import {
  jsonError,
  jsonOk,
  rateLimited,
  readJsonObject,
  requireActiveSupportOrAdmin,
  supportDeskActionsLimiter,
  supportDeskRpc,
  validReason,
  validUuid,
} from "@/server/support-desk-access";

type Context = { params: Promise<{ reportId: string }> };

const VALID_ACTIONS = ["start_review", "resolve", "dismiss", "escalate_to_admin"] as const;
const VALID_ADMIN_ACTIONS = ["suspend_account", "unpublish_listing", "both", "review"] as const;

export async function POST(request: Request, context: Context) {
  const session = await requireActiveSupportOrAdmin(request);
  if ("response" in session && session.response) return session.response;

  const limited = rateLimited(supportDeskActionsLimiter, request, session.user.id);
  if (limited) return limited;

  const { reportId } = await context.params;
  const input = await readJsonObject(request);
  if (!input || !validUuid(reportId)) return jsonError("Invalid report request.", 400);

  const operationId = input.operationId;
  const action = input.action;
  const note = input.note;
  const recommendedAdminAction = input.recommendedAdminAction ?? null;

  if (
    !validUuid(operationId) ||
    typeof action !== "string" ||
    !VALID_ACTIONS.includes(action as (typeof VALID_ACTIONS)[number]) ||
    (action !== "start_review" && !validReason(note))
  ) {
    return jsonError("Invalid report action parameters.", 400);
  }

  if (
    recommendedAdminAction !== null &&
    (typeof recommendedAdminAction !== "string" ||
      !VALID_ADMIN_ACTIONS.includes(recommendedAdminAction as (typeof VALID_ADMIN_ACTIONS)[number]))
  ) {
    return jsonError("Invalid recommended admin action.", 400);
  }

  const { data, error } = await supportDeskRpc(session.supabase, "support_desk_act_on_abuse_report", {
    p_report_id: reportId,
    p_operation_id: operationId,
    p_action: action,
    p_note: typeof note === "string" ? note.trim() : null,
    p_recommended_admin_action: action === "escalate_to_admin" ? recommendedAdminAction : null,
  });

  if (error?.code === "42501") {
    return jsonError("Support workspace access is restricted to active customer support staff and administrators.", 403);
  }
  if (error?.code === "23505") {
    return jsonError("This operation ID was already used for a different action. Reload and retry.", 409);
  }
  if (error?.code === "P0002") {
    return jsonError("Abuse report not found.", 404);
  }
  if (error?.code === "22023") {
    return jsonError(error.message || "Invalid report action or status transition.", 400);
  }
  if (error) {
    return jsonError("The report action could not be completed. Please retry.", 503);
  }

  return jsonOk({ result: data });
}
