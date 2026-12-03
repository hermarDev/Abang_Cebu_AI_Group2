import { createClient } from "@supabase/supabase-js";
import { expect, it, vi } from "vitest";
import { buildNotificationSearchFilter, fetchNotifications } from "./notifications-api";

it("normalizes punctuation and whitespace in notification search", () => {
  expect(buildNotificationSearchFilter("  Rent, (due). %* \"soon\"\n\t 'please' "))
    .toBe("title.ilike.%Rent due soon please%,body.ilike.%Rent due soon please%");
  expect(buildNotificationSearchFilter("Unit_2-B")).toBe("title.ilike.%Unit_2-B%,body.ilike.%Unit_2-B%");
});

it("drops punctuation-only searches and limits terms to 80 characters", () => {
  expect(buildNotificationSearchFilter(" ,().%*\"'\t ")).toBeNull();
  const term = "a".repeat(80);
  expect(buildNotificationSearchFilter(term + "b")).toBe(`title.ilike.%${term}%,body.ilike.%${term}%`);
});

function notificationClient() {
  const fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    if (url.pathname.endsWith("/rpc/get_notification_tab_counts")) {
      return Response.json({ all: 72, unread: 5, messages: 6 });
    }
    return new Response(init?.method === "HEAD" ? null : JSON.stringify([{ id: "notice" }]), {
      headers: { "content-range": init?.method === "HEAD" ? "*/5" : "0-0/72" },
    });
  });
  const client = createClient("https://database.example.test", "test-key", {
    auth: { persistSession: false },
    global: { fetch },
  });
  return { client: client as unknown as Parameters<typeof fetchNotifications>[0], fetch };
}

it("scopes the list to the recipient and applies unread, type, search and pagination filters", async () => {
  const { client, fetch } = notificationClient();
  const result = await fetchNotifications(client, "recipient", {
    unreadOnly: true,
    types: ["message", "support"],
    search: "Rent, due",
    limit: 200,
    offset: 10,
  });

  const list = new URL(String(fetch.mock.calls[0][0]));
  expect(list.pathname).toBe("/rest/v1/notifications");
  expect(Object.fromEntries(list.searchParams)).toEqual({
    select: "*",
    recipient_id: "eq.recipient",
    is_read: "eq.false",
    type: "in.(message,support)",
    or: "(title.ilike.%Rent due%,body.ilike.%Rent due%)",
    order: "created_at.desc",
    offset: "10",
    limit: "50",
  });
  const [countUrl, countRequest] = fetch.mock.calls[1];
  expect(countRequest?.method).toBe("HEAD");
  expect(Object.fromEntries(new URL(String(countUrl)).searchParams)).toEqual({
    select: "*",
    recipient_id: "eq.recipient",
    is_read: "eq.false",
  });
  expect(result).toEqual({
    notifications: [{ id: "notice" }],
    totalCount: 72,
    unreadCount: 5,
    hasMore: true,
    tabCounts: undefined,
  });
});

it("omits empty filters and uses the tab counts RPC when requested", async () => {
  const { client, fetch } = notificationClient();
  const result = await fetchNotifications(client, "recipient", {
    types: [],
    search: " * ",
    offset: -1,
    includeCounts: true,
  });

  expect(Object.fromEntries(new URL(String(fetch.mock.calls[0][0])).searchParams)).toEqual({
    select: "*",
    recipient_id: "eq.recipient",
    order: "created_at.desc",
    offset: "0",
    limit: "20",
  });
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(new URL(String(fetch.mock.calls[1][0])).pathname).toBe("/rest/v1/rpc/get_notification_tab_counts");
  expect(result.unreadCount).toBe(5);
  expect(result.tabCounts).toEqual({ all: 72, unread: 5, messages: 6, listings: 0, system: 0 });
});
