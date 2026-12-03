vi.mock("server-only", () => ({}));
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  fetchLandlordMapData,
  fetchLandlordPortfolio,
  invalidateLandlordPortfolioCache,
  signPropertyDraftMediaUrls,
} from "./landlord-properties";

import { resetSignedPhotoCache, signSubmittedPhotos } from "./rentals/public-rentals";

const mocks = vi.hoisted(() => ({ createSignedUrls: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({ storage: { from: () => ({ createSignedUrls: mocks.createSignedUrls }) } }),
}));

type TableResults = Record<string, { data: unknown; error: unknown }>;

function createMockSupabase(results: TableResults, rpcResult = { data: [], error: null }) {
  const from = vi.fn((table: string) => {
    const chain: Record<string, unknown> = {
      select: () => chain,
      eq: () => chain,
      in: () => chain,
      order: () => chain,
      limit: () => chain,
      range: () => chain,
      then: (resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) =>
        Promise.resolve(results[table] ?? { data: [], error: null }).then(resolve, reject),
    };
    return chain;
  });
  return {
    from,
    rpc: vi.fn().mockResolvedValue(rpcResult),
  };
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.unstubAllEnvs();
  invalidateLandlordPortfolioCache();
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
  resetSignedPhotoCache();
});

describe("landlord-properties caching", () => {
  it("caches landlord portfolio per user for 30s and invalidates cleanly", async () => {
    vi.stubEnv("VITEST", "");
    const supabase = createMockSupabase({
      listings: { data: [{ id: "l1", title: "Studio", price: 8000, property_type: "studio", address: "IT Park", city: "Cebu", is_available: true, status: "published" }], error: null },
      properties: { data: [], error: null },
      property_submissions: { data: [], error: null },
      property_drafts: { data: [], error: null },
    });

    const first = await fetchLandlordPortfolio(supabase as never, "landlord-1");
    const second = await fetchLandlordPortfolio(supabase as never, "landlord-1");
    expect(first.items).toHaveLength(1);
    expect(second.items).toHaveLength(1);
    expect(supabase.from).toHaveBeenCalledTimes(4);

    invalidateLandlordPortfolioCache("landlord-1");
    await fetchLandlordPortfolio(supabase as never, "landlord-1");
    expect(supabase.from).toHaveBeenCalledTimes(8);
  });

  it("deduplicates concurrent in-flight portfolio requests", async () => {
    vi.stubEnv("VITEST", "");
    let resolveRpc!: (value: { data: unknown; error: unknown }) => void;
    const supabase = createMockSupabase({
      listings: { data: [], error: null },
      properties: { data: [], error: null },
      property_submissions: { data: [], error: null },
      property_drafts: { data: [], error: null },
    });
    supabase.rpc = vi.fn(() => new Promise((resolve) => { resolveRpc = resolve; }));

    const p1 = fetchLandlordPortfolio(supabase as never, "landlord-2");
    const p2 = fetchLandlordPortfolio(supabase as never, "landlord-2");
    resolveRpc({ data: [], error: null });

    const [r1, r2] = await Promise.all([p1, p2]);
    expect(r1).toEqual(r2);
    expect(supabase.rpc).toHaveBeenCalledTimes(1);
  });

  it("does not cache portfolio responses when a table query fails", async () => {
    vi.stubEnv("VITEST", "");
    const supabase = createMockSupabase({
      listings: { data: null, error: { message: "db error" } },
      properties: { data: [], error: null },
      property_submissions: { data: [], error: null },
      property_drafts: { data: [], error: null },
    });

    const first = await fetchLandlordPortfolio(supabase as never, "landlord-err");
    expect(first.errors.listings).toBe(true);

    await fetchLandlordPortfolio(supabase as never, "landlord-err");
    expect(supabase.from).toHaveBeenCalledTimes(8);
  });

  it("refreshes signed draft media at 45 minutes with one-hour URL expiry", async () => {
    vi.stubEnv("VITEST", "");
    vi.useFakeTimers();
    const path = `owner/draft/op/${"a".repeat(64)}.jpg`;
    mocks.createSignedUrls.mockResolvedValue({
      data: [{ path, signedUrl: "https://signed.test/a.jpg" }],
      error: null,
    });

    expect((await signPropertyDraftMediaUrls([path])).signed.get(path)).toBe("https://signed.test/a.jpg");
    expect(mocks.createSignedUrls).toHaveBeenCalledWith([path], 3600);
    await vi.advanceTimersByTimeAsync(45 * 60_000 - 1);
    await signPropertyDraftMediaUrls([path]);
    expect(mocks.createSignedUrls).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    await signPropertyDraftMediaUrls([path]);
    expect(mocks.createSignedUrls).toHaveBeenCalledTimes(2);
  });

  it("bypasses the signed draft media cache under VITEST", async () => {
    vi.stubEnv("VITEST", "true");
    const path = `owner/draft/op/${"a".repeat(64)}.jpg`;
    const url = "https://signed.test/a.jpg";
    mocks.createSignedUrls.mockResolvedValue({ data: [{ path, signedUrl: url }], error: null });

    await signPropertyDraftMediaUrls([path]);
    await signPropertyDraftMediaUrls([path]);

    expect(mocks.createSignedUrls.mock.calls).toEqual([[[path], 3600], [[path], 3600]]);
  });

  it("shares signed URLs across landlord and public loaders and clears them on reset", async () => {
    vi.stubEnv("VITEST", "");
    const path = `aaa/bbb/ccc/${"a".repeat(64)}.jpg`;
    const rows = [{ photo_paths: [path] }];
    const url = "https://signed.test/shared.jpg";
    mocks.createSignedUrls.mockResolvedValue({ data: [{ path, signedUrl: url }], error: null });

    await signPropertyDraftMediaUrls([path]);
    expect((await signSubmittedPhotos(rows)).get(path)).toBe(url);
    expect(mocks.createSignedUrls).toHaveBeenCalledTimes(1);
    resetSignedPhotoCache();
    await signPropertyDraftMediaUrls([path]);
    expect(mocks.createSignedUrls).toHaveBeenCalledTimes(2);
  });

  it("caches landlord map data for 30s and clears on invalidation", async () => {
    vi.stubEnv("VITEST", "");
    const supabase = createMockSupabase({
      listings: { data: [{ id: "l1", title: "Room", price: 5000, property_type: "room", address: "Lahug", city: "Cebu", latitude: 10.3, longitude: 123.9, is_available: true, status: "published" }], error: null },
      properties: { data: [], error: null },
      property_submissions: { data: [], error: null },
    });

    await fetchLandlordMapData(supabase as never, "landlord-map");
    await fetchLandlordMapData(supabase as never, "landlord-map");
    expect(supabase.from).toHaveBeenCalledTimes(3);

    invalidateLandlordPortfolioCache("landlord-map");
    await fetchLandlordMapData(supabase as never, "landlord-map");
    expect(supabase.from).toHaveBeenCalledTimes(6);
  });
});
