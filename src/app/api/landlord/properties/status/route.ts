import { createRoleGuard, jsonError, noStoreHeaders, uuidPattern } from "@/server/role-access";

const access = createRoleGuard({
  allowedRoles: ["landlord"],
  unauthenticatedMessage: "Sign in required.",
  forbiddenMessage: "Landlord account required.",
});

export async function GET(request: Request) {
  const session = await access(request);
  if ("response" in session && session.response) return session.response;
  const operationId = new URL(request.url).searchParams.get("operationId");
  if (operationId !== null && !uuidPattern.test(operationId)) return jsonError("Invalid operation id.", 400);
  const { data, error } = await session.supabase.rpc("landlord_property_status", { p_operation_id: operationId });
  if (error) return jsonError("Status could not be loaded. Please retry.", 503);
  return Response.json(data ?? {}, { headers: noStoreHeaders });
}
