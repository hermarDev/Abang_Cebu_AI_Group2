import { afterEach, expect, it, vi } from "vitest";
import { getSiteOrigin } from "./site-origin";

afterEach(() => vi.unstubAllEnvs());

it.each(["https://example.test", " https://example.test/ "])("normalizes %s", (url) => {
  vi.stubEnv("NEXT_PUBLIC_SITE_URL", url);
  expect(getSiteOrigin()).toBe("https://example.test");
});

it.each([
  "https://user:pass@example.test",
  "https://example.test/path",
  "https://example.test//",
  "https://example.test/?query=value",
  "https://example.test/#fragment",
  "ftp://example.test",
])("rejects %s", (url) => {
  vi.stubEnv("NEXT_PUBLIC_SITE_URL", url);
  expect(getSiteOrigin).toThrow("Invalid site origin");
});

it("rejects a malformed URL", () => {
  vi.stubEnv("NEXT_PUBLIC_SITE_URL", "not a URL");
  expect(getSiteOrigin).toThrow(TypeError);
});

it.each([undefined, "   "])("requires explicit configuration for %s", (value) => {
  vi.stubEnv("NEXT_PUBLIC_SITE_URL", value);
  expect(getSiteOrigin).toThrow("Site origin is required");
});

it("permits HTTP in development only", () => {
  vi.stubEnv("NEXT_PUBLIC_SITE_URL", "http://localhost:3000/");
  vi.stubEnv("NODE_ENV", "development");
  expect(getSiteOrigin()).toBe("http://localhost:3000");
  vi.stubEnv("NODE_ENV", "production");
  expect(getSiteOrigin).toThrow("Invalid site origin");
});
