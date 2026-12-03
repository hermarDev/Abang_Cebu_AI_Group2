import { beforeEach, expect, it, vi } from "vitest";
import { createAdminClient } from "@/lib/supabase/admin";
import { querySupportDeskTickets } from "./support-desk-tickets";

vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: vi.fn() }));

const missing = "11111111-1111-4111-8111-111111111111";
const empty = "22222222-2222-4222-8222-222222222222";
const numbered = "33333333-3333-4333-8333-333333333333";
const params = { limit: 20, offset: 5 };

function ticketClient(data: unknown, error: unknown = null) {
  return { rpc: vi.fn().mockResolvedValue({ data, error }) };
}

function adminLookup() {
  const lookup = vi.fn();
  const select = vi.fn().mockReturnValue({ in: lookup });
  const from = vi.fn().mockReturnValue({ select });
  vi.mocked(createAdminClient).mockReturnValue({ from } as unknown as ReturnType<typeof createAdminClient>);
  return { lookup, select, from };
}

beforeEach(() => vi.resetAllMocks());

it("backfills missing numbers for valid ticket IDs and preserves partial results", async () => {
  const rows = [{ id: missing }, { id: empty, ticketNumber: "" }, { id: numbered, ticketNumber: "SUP-3" }, { id: "invalid" }, null];
  const client = ticketClient(rows);
  const { from, select, lookup } = adminLookup();
  lookup.mockResolvedValue({
    data: [{ id: missing, ticket_number: "SUP-1" }, { id: empty, ticket_number: "" }, null],
  });
  const cursorCreatedAt = "2026-01-01T00:00:00Z";

  expect(await querySupportDeskTickets(client, {
    ...params, status: "open", cursorCreatedAt, cursorId: missing,
  })).toEqual({ data: [{ id: missing, ticketNumber: "SUP-1" }, ...rows.slice(1)], error: null });
  expect(client.rpc).toHaveBeenCalledWith("support_desk_list_tickets", {
    p_status: "open",
    p_category: null,
    p_search: null,
    p_ticket_id: null,
    p_limit: 20,
    p_offset: 5,
    p_cursor_created_at: cursorCreatedAt,
    p_cursor_id: missing,
  });
  expect(from).toHaveBeenCalledWith("support_tickets");
  expect(select).toHaveBeenCalledWith("id,ticket_number");
  expect(lookup).toHaveBeenCalledWith("id", [missing, empty]);
  expect(rows[0]).toEqual({ id: missing });
});

it("skips the admin lookup when no eligible ticket is missing a number", async () => {
  const rows = [null, { id: "invalid" }, { id: numbered, ticketNumber: "SUP-3" }];
  const client = ticketClient(rows);
  const result = await querySupportDeskTickets(client, { ...params, cursorId: missing });
  expect(result.data).toBe(rows);
  expect(createAdminClient).not.toHaveBeenCalled();
  expect(client.rpc.mock.calls[0][1]).not.toHaveProperty("p_cursor_id");
});

it.each([null, [], [{ id: missing, ticket_number: 42 }]])("keeps RPC rows for unusable admin data %#", async (data) => {
  const rows = [{ id: missing }];
  adminLookup().lookup.mockResolvedValue({ data });
  expect(await querySupportDeskTickets(ticketClient(rows), params)).toEqual({ data: rows, error: null });
});

it("keeps RPC rows when the admin lookup rejects", async () => {
  const rows = [{ id: missing }];
  adminLookup().lookup.mockRejectedValue(new Error("admin unavailable"));
  expect(await querySupportDeskTickets(ticketClient(rows), params)).toEqual({ data: rows, error: null });
});

it("passes through an RPC error without using the admin client", async () => {
  const error = { message: "RPC unavailable" };
  expect(await querySupportDeskTickets(ticketClient(null, error), params)).toEqual({ data: null, error });
  expect(createAdminClient).not.toHaveBeenCalled();
});
