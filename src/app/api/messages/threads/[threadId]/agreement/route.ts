import { agreementLimiter } from "@/server/api-limiters";
import { invalidateLandlordPortfolioCache } from "@/server/landlord-portfolio-cache";
import { invalidatePublicRentalsCache } from "@/server/rentals/public-rentals";
import {
  limited,
  readJson,
  reply,
  requireMessagingUser,
  rpcFailure,
  uuidPattern,
} from "@/server/messaging-api";

type Context = { params: Promise<{ threadId: string }> };
const badThread = () => reply({ error: "Choose a valid conversation." }, 400);

export async function POST(request: Request, context: Context) {
  try {
    const session = await requireMessagingUser(request);
    if (session.response) return session.response;
    const limit = limited(agreementLimiter, request, session.user.id);
    if (limit) return limit;
    const { threadId } = await context.params;
    if (!uuidPattern.test(threadId)) return badThread();

    const parsed = await readJson(request);
    if (parsed instanceof Response) return parsed;
    const { operationId, agree, unitId, expectedVersion } = parsed;
    if (typeof operationId !== "string" || !uuidPattern.test(operationId)) {
      return reply({ error: "Invalid request id." }, 400);
    }
    if (
      expectedVersion !== undefined &&
      expectedVersion !== null &&
      (typeof expectedVersion !== "number" || !Number.isInteger(expectedVersion) || expectedVersion < 0)
    ) {
      return reply({ error: "Invalid agreement version." }, 400);
    }
    const isAgree = agree !== false;
    const effectiveUnitId = typeof unitId === "string" && uuidPattern.test(unitId) ? unitId : null;

    const { data, error } = await session.supabase.rpc("set_rental_agreement_consent", {
      p_conversation_id: threadId,
      p_operation_id: operationId,
      p_agree: isAgree,
      p_unit_id: effectiveUnitId,
      ...(typeof expectedVersion === "number" ? { p_expected_version: expectedVersion } : {}),
    });

    if (error) {
      if (error.code === "22023" && error.message === "rental agreements are only supported for unit-managed properties") {
        return reply({ error: "Rental agreements are only supported for unit-managed properties." }, 400);
      }
      return rpcFailure(error.code, { "42501": 403, "22023": 400, "40001": 409 }, error.message);
    }

    if ((data as { bothAgreed?: boolean } | null)?.bothAgreed === true) {
      invalidatePublicRentalsCache();
      invalidateLandlordPortfolioCache();
    }

    return reply({ agreement: data }, 200);
  } catch {
    return rpcFailure(undefined, {});
  }
}
