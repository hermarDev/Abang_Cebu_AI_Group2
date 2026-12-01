import { beforeEach, describe, expect, it, vi } from "vitest";
import { resetSignedPhotoCache } from "@/server/rentals/public-rentals";
vi.mock("server-only", () => ({}));

const mocks = vi.hoisted(() => ({ getUser: vi.fn(), profile: vi.fn(), rpc: vi.fn(), createSignedUrls: vi.fn(), createAvatarSignedUrls: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    storage: {
      from: (bucket: string) => ({
        createSignedUrls: bucket === "profile-avatars" ? mocks.createAvatarSignedUrls : mocks.createSignedUrls,
      }),
    },
  }),
}));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({
  auth: { getUser: mocks.getUser },
  rpc: mocks.rpc,
  from: (table: string) => {
    if (table === "profiles") return { select: () => ({ eq: () => ({ maybeSingle: mocks.profile }) }) };
    throw new Error(`Unexpected table ${table}`);
  },
}) }));

let uid = "account-b"; // fresh actor per test so the in-memory rate limiter only trips in the 429 tests
let actorCounter = 0;
const uuid = "12345678-1234-4234-8234-123456789abc";
const uuid2 = "22345678-1234-4234-8234-123456789abc";
let ipCounter = 0; // unique IP per request so the in-memory rate limiter only trips in the 429 tests
const headers = (...args: [expected?: string]): Record<string, string> => ({
  "content-type": "application/json", "x-forwarded-for": `10.0.0.${++ipCounter}`,
  ...(args.length === 0 ? { "x-expected-user-id": uid } : args[0] === undefined ? {} : { "x-expected-user-id": args[0] }),
});

beforeEach(() => {
  vi.resetAllMocks();
  resetSignedPhotoCache();
  uid = `account-b-${++actorCounter}`;
  mocks.getUser.mockResolvedValue({ data: { user: { id: uid } }, error: null });
  mocks.profile.mockResolvedValue({ data: { role: "renter", is_suspended: false }, error: null });
  mocks.rpc.mockResolvedValue({ data: null, error: null });
  mocks.createSignedUrls.mockResolvedValue({ data: [], error: null });
  mocks.createAvatarSignedUrls.mockResolvedValue({ data: [], error: null });
});

import { GET, POST } from "./route";

const path = `${uuid}/${uuid}/${uuid}/${"a".repeat(64)}.jpg`;
const thread = (over: Record<string, unknown> = {}) => ({
  id: uuid, listingPhotoPath: path,
  counterpart: { id: uuid2, fullName: "Ana", avatarUrl: `${uuid2}/a.png`, email: "leak@x.com", phone_number: "0917", phoneNumber: "0917" },
  ...over,
});
const get = (h: Record<string, string>, qs = "") => GET(new Request(`http://localhost/api/messages/threads${qs}`, { headers: h }));

describe("GET /api/messages/threads", () => {
  const CALL = get;
  it("401 when signed out", async () => {
    mocks.getUser.mockResolvedValue({ data: { user: null }, error: null });
    const r = await CALL(headers());
    expect(r.status).toBe(401);
    expect(r.headers.get("Cache-Control")).toBe("no-store");
  });
  it.each([["mismatched", "account-a"], ["missing", undefined]])("409 on %s expected user before any query", async (_n, expected) => {
    const r = await CALL(headers(expected));
    expect(r.status).toBe(409);
    expect(mocks.profile).not.toHaveBeenCalled();
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
  it("503 when the profile lookup fails", async () => {
    mocks.profile.mockResolvedValue({ data: null, error: { message: "x" } });
    expect((await CALL(headers())).status).toBe(503);
  });
  it.each([[{ role: "renter", is_suspended: true }], [{ role: "admin", is_suspended: false }], [null]])("403 for suspended, admin or missing profile %#", async (profile) => {
    mocks.profile.mockResolvedValue({ data: profile, error: null });
    expect((await CALL(headers())).status).toBe(403);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("keeps listingOwner independent of the viewer-relative counterpart, signs its avatar and strips contact fields", async () => {
    const owner = { id: uuid, fullName: "abangcebu landlord", role: "landlord", avatarUrl: `${uuid}/o.png`, email: "owner@x.com", phone_number: "0918" };
    const renterAsCounterpart = { id: uuid2, fullName: "abangcebu renter", role: "renter", avatarUrl: null };
    mocks.rpc.mockResolvedValue({ data: [thread({ counterpart: renterAsCounterpart, listingOwner: owner }), thread({ counterpart: renterAsCounterpart, listingOwner: null }), thread({ counterpart: renterAsCounterpart })], error: null });
    mocks.createAvatarSignedUrls.mockResolvedValue({ data: [{ path: `${uuid}/o.png`, signedUrl: `https://signed.example/${uuid}.png` }], error: null });
    const { threads } = await (await get(headers())).json();
    expect(threads[0].listingOwner).toEqual({ id: uuid, fullName: "abangcebu landlord", role: "landlord", avatarUrl: `https://signed.example/${uuid}.png` });
    expect(threads[0].counterpart.fullName).toBe("abangcebu renter");
    expect(threads[1].listingOwner).toBeNull();
    expect(threads[2]).not.toHaveProperty("listingOwner");
    expect(JSON.stringify(threads)).not.toMatch(/owner@x\.com|0918/);
  });

  it("batch-signs unique counterpart and listingOwner avatars in a single createSignedUrls call", async () => {
    const owner = { id: uuid, fullName: "Owner", role: "landlord", avatarUrl: `${uuid}/o.png` };
    const c1 = { id: uuid2, fullName: "Ana", avatarUrl: `${uuid2}/a.png` };
    const c2 = { id: uuid2, fullName: "Ana", avatarUrl: `${uuid2}/a.png` };
    const cHttps = { id: "32345678-1234-4234-8234-123456789abc", fullName: "Web", avatarUrl: "https://cdn.example/avatar.png" };
    const cBad = { id: "42345678-1234-4234-8234-123456789abc", fullName: "Spoof", avatarUrl: `${uuid}/o.png` };
    mocks.rpc.mockResolvedValue({
      data: [
        thread({ id: uuid, counterpart: c1, listingOwner: owner }),
        thread({ id: uuid2, counterpart: c2, listingOwner: owner }),
        thread({ id: "32345678-1234-4234-8234-123456789abc", counterpart: cHttps }),
        thread({ id: "42345678-1234-4234-8234-123456789abc", counterpart: cBad }),
      ],
      error: null,
    });
    mocks.createAvatarSignedUrls.mockResolvedValue({
      data: [
        { path: `${uuid2}/a.png`, signedUrl: "https://signed.example/a.png" },
        { path: `${uuid}/o.png`, signedUrl: "https://signed.example/o.png" },
      ],
      error: null,
    });
    const { threads } = await (await get(headers())).json();
    expect(mocks.createAvatarSignedUrls).toHaveBeenCalledTimes(1);
    expect(mocks.createAvatarSignedUrls).toHaveBeenCalledWith([`${uuid2}/a.png`, `${uuid}/o.png`], 60 * 60 * 24 * 7);
    expect(threads[0].counterpart.avatarUrl).toBe("https://signed.example/a.png");
    expect(threads[1].counterpart.avatarUrl).toBe("https://signed.example/a.png");
    expect(threads[0].listingOwner.avatarUrl).toBe("https://signed.example/o.png");
    expect(threads[2].counterpart.avatarUrl).toBe("https://cdn.example/avatar.png");
    expect(threads[3].counterpart.avatarUrl).toBeNull();
  });

  it("signs thumbnails and avatars and leaks no contact details or raw paths", async () => {
    mocks.rpc.mockResolvedValue({ data: [thread(), thread({ id: uuid2, listingPhotoPath: "https://cdn.example/p.jpg" }), thread({ listingPhotoPath: "../etc/passwd" })], error: null });
    mocks.createSignedUrls.mockResolvedValue({ data: [{ path, signedUrl: "https://signed.example/t.jpg" }], error: null });
    mocks.createAvatarSignedUrls.mockResolvedValue({ data: [{ path: `${uuid2}/a.png`, signedUrl: "https://signed.example/a.png" }], error: null });
    const r = await get(headers(), "?archived=true");
    const { threads } = await r.json();
    expect(r.status).toBe(200);
    expect(mocks.rpc).toHaveBeenCalledWith("list_rental_conversations", { p_include_archived: true });
    expect(mocks.createSignedUrls).toHaveBeenCalledWith([path], 3600);
    expect(threads.map((t: { listingThumbnailUrl: string | null }) => t.listingThumbnailUrl)).toEqual(["https://signed.example/t.jpg", "https://cdn.example/p.jpg", null]);
    expect(threads.map((t: { listingPhotoUrl: string | null }) => t.listingPhotoUrl)).toEqual(["https://signed.example/t.jpg", "https://cdn.example/p.jpg", null]);
    expect(threads[0].counterpart).toEqual({ id: uuid2, fullName: "Ana", avatarUrl: "https://signed.example/a.png" });
    expect(threads[0]).not.toHaveProperty("listingPhotoPath");
    expect(JSON.stringify(threads)).not.toMatch(/leak@x\.com|0917/);
  });
  it("degrades to null thumbnail when signing throws", async () => {
    mocks.rpc.mockResolvedValue({ data: [thread()], error: null });
    mocks.createSignedUrls.mockRejectedValue(new Error("boom"));
    const { threads } = await (await get(headers())).json();
    expect(threads[0].listingThumbnailUrl).toBeNull();
  });
  it("defaults to non-archived and lets landlords list", async () => {
    mocks.profile.mockResolvedValue({ data: { role: "landlord", is_suspended: false }, error: null });
    mocks.rpc.mockResolvedValue({ data: [], error: null });
    expect((await get(headers())).status).toBe(200);
    expect(mocks.rpc).toHaveBeenCalledWith("list_rental_conversations", { p_include_archived: false });
  });
});

const post = (body: unknown, h = headers()) => POST(new Request("http://localhost/api/messages/threads", { method: "POST", headers: h, body: JSON.stringify(body) }));
const valid = { listingId: uuid, operationId: uuid2, body: "  Is it available?  " };

describe("POST /api/messages/threads", () => {
  const CALL = (h: Record<string, string>) => post(valid, h);
  it("401 when signed out", async () => {
    mocks.getUser.mockResolvedValue({ data: { user: null }, error: null });
    const r = await CALL(headers());
    expect(r.status).toBe(401);
    expect(r.headers.get("Cache-Control")).toBe("no-store");
  });
  it.each([["mismatched", "account-a"], ["missing", undefined]])("409 on %s expected user before any query", async (_n, expected) => {
    const r = await CALL(headers(expected));
    expect(r.status).toBe(409);
    expect(mocks.profile).not.toHaveBeenCalled();
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
  it("503 when the profile lookup fails", async () => {
    mocks.profile.mockResolvedValue({ data: null, error: { message: "x" } });
    expect((await CALL(headers())).status).toBe(503);
  });
  it.each([[{ role: "renter", is_suspended: true }], [{ role: "admin", is_suspended: false }], [null]])("403 for suspended, admin or missing profile %#", async (profile) => {
    mocks.profile.mockResolvedValue({ data: profile, error: null });
    expect((await CALL(headers())).status).toBe(403);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("403 when a landlord starts an inquiry", async () => {
    mocks.profile.mockResolvedValue({ data: { role: "landlord", is_suspended: false }, error: null });
    const r = await post(valid);
    expect(r.status).toBe(403);
    expect(await r.json()).toEqual({ error: "Only renter accounts can start a listing inquiry." });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
  it.each([
    ["bad listing", { ...valid, listingId: "nope" }],
    ["bad operation", { ...valid, operationId: "nope" }],
    ["empty body", { ...valid, body: "   " }],
    ["long body", { ...valid, body: "x".repeat(2001) }],
    ["non-string body", { ...valid, body: 5 }],
  ])("400 on %s", async (_n, body) => {
    expect((await post(body)).status).toBe(400);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
  it("413 when the JSON request body exceeds 64 KB", async () => {
    const r = await post({ ...valid, body: "x".repeat(64 * 1024) });
    expect(r.status).toBe(413);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
  it("201 with trimmed body, 200 when replayed", async () => {
    mocks.rpc.mockResolvedValue({ data: { conversationId: "c", messageId: "m", createdAt: "t" }, error: null });
    const r = await post(valid);
    expect(r.status).toBe(201);
    expect(await r.json()).toEqual({ conversationId: "c", messageId: "m", createdAt: "t", replayed: false });
    expect(mocks.rpc).toHaveBeenCalledWith("send_initial_rental_inquiry", { p_listing_id: uuid, p_operation_id: uuid2, p_body: "Is it available?" });
    mocks.rpc.mockResolvedValue({ data: { conversationId: "c", messageId: "m", createdAt: "t", replayed: true }, error: null });
    const again = await post(valid);
    expect(again.status).toBe(200);
    expect((await again.json()).replayed).toBe(true);
  });
  it.each([["23505", 409], ["42501", 403], ["22023", 404], ["XX000", 503]])("maps rpc %s to %i (blocked/unpublished -> 403)", async (code, status) => {
    mocks.rpc.mockResolvedValue({ data: null, error: { code } });
    expect((await post(valid)).status).toBe(status);
  });
  it.each([
    ["cannot message your own listing", 400, "You cannot message your own listing."],
    ["only active renters can send inquiries", 403, "Only active renters can send inquiries."],
    ["listing is not publicly available", 403, "This listing is not currently available for inquiries."],
    ["landlord account is unavailable", 403, "The landlord account is currently unavailable."],
    ["conversation is blocked", 403, "You cannot message this user."],
  ])("passes through descriptive error for '%s'", async (msg, status, expectedError) => {
    mocks.rpc.mockResolvedValue({ data: null, error: { code: "42501", message: msg } });
    const r = await post(valid);
    expect(r.status).toBe(status);
    expect(await r.json()).toEqual({ error: expectedError });
  });
  it("429 with Retry-After after 10 inquiries", async () => {
    mocks.getUser.mockResolvedValue({ data: { user: { id: "rate-limited-user" } }, error: null });
    mocks.rpc.mockResolvedValue({ data: { conversationId: "c", messageId: "m", createdAt: "t" }, error: null });
    const h = headers("rate-limited-user");
    for (let i = 0; i < 10; i++) expect((await post(valid, h)).status).toBe(201);
    const r = await post(valid, h);
    expect(r.status).toBe(429);
    expect(Number(r.headers.get("Retry-After"))).toBeGreaterThan(0);
  });
});
