import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "./route";

const { exchangeCodeForSession, getUser, profile } = vi.hoisted(() => ({ exchangeCodeForSession: vi.fn(), getUser: vi.fn(), profile: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth: { exchangeCodeForSession, getUser }, from: () => ({ select: () => ({ eq: () => ({ maybeSingle: profile }) }) }) }) }));

function request(query: string) {
  return new Request(`http://localhost/auth/callback${query}`);
}

describe("auth callback route", () => {
  beforeEach(() => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "http://localhost");
    exchangeCodeForSession.mockReset().mockResolvedValue({ error: null });
    getUser.mockReset().mockResolvedValue({ data: { user: null }, error: null });
    profile.mockReset();
  });
  afterEach(() => vi.unstubAllEnvs());

  it.each([
    ["admin", "/admin/dashboard"], ["landlord", "/landlord/dashboard"],
    ["customer_support", "/support-desk/dashboard"], ["verification_officer", "/verification/dashboard"],
  ])("redirects %s after a non-recovery callback", async (role, destination) => {
    getUser.mockResolvedValue({ data: { user: { id: "user" } }, error: null });
    profile.mockResolvedValue({ data: { role, is_suspended: false }, error: null });
    const response = await GET(request("?code=test-code&next=%2F"));
    expect(response.headers.get("location")).toBe(`http://localhost${destination}`);
  });

  it("uses NEXT_PUBLIC_SITE_URL canonical origin when configured", async () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://abangcebu.tech");
    const response = await GET(request("?code=test-code&next=%2F"));
    expect(response.headers.get("location")).toBe("https://abangcebu.tech/");
  });

  it.each(["", "invalid", "http://example.com", "https://user:pass@example.com", "https://example.com/path", "https://example.com/?x=1", "https://example.com/#x"])("rejects invalid production canonical origin without exchanging code", async (siteUrl) => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", siteUrl);
    const response = await GET(new Request("https://attacker.example/auth/callback?code=one-time-code"));
    expect(response.status).toBe(503);
    expect(response.headers.get("location")).toBeNull();
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(exchangeCodeForSession).not.toHaveBeenCalled();
  });

  it.each(["?type=recovery", "?type=recovery&code=one-time-code&next=%2Freset-password", "?type=recovery&code=x&next=%2F%2Fevil.example"])(
    "forwards recovery parameters to the dedicated callback without exchanging a code",
    async (query) => {
      const response = await GET(request(query));
      expect(response.status).toBe(307);
      expect(response.headers.get("location")).toBe(`http://localhost/auth/reset-password/callback${query}`);
      expect(response.headers.get("cache-control")).toBe("no-store");
      expect(response.headers.get("referrer-policy")).toBe("no-referrer");
      expect(response.headers.get("set-cookie")).toBeNull();
      expect(exchangeCodeForSession).not.toHaveBeenCalled();
    },
  );

  it.each([
    ["missing", "", "/login?error=invalid_auth_link"],
    ["rejected", "?code=x", "/login?error=expired_auth_link"],
    ["thrown", "?code=x", "/login?error=auth_callback_failed"],
    ["success", "?code=x&next=%2Faccount", "/account"],
  ])("keeps the %s sign-in callback redirect private", async (outcome, query, target) => {
    if (outcome === "rejected") exchangeCodeForSession.mockResolvedValue({ error: { message: "expired" } });
    if (outcome === "thrown") exchangeCodeForSession.mockRejectedValue(new Error("offline"));
    const response = await GET(request(query));
    expect(response.headers.get("location")).toBe(`http://localhost${target}`);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("referrer-policy")).toBe("no-referrer");
  });
});
