import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  profile: vi.fn(),
  redirect: vi.fn(),
  createPublicClient: vi.fn(),
  loadPublicRentals: vi.fn(),
}));
vi.mock("@/lib/supabase/server", () => ({
  createPublicClient: mocks.createPublicClient,
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: "test-user" } }, error: null }) },
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: mocks.profile }) }) }),
  }),
}));
vi.mock("@/server/rentals/public-rentals", () => ({ loadPublicRentals: mocks.loadPublicRentals }));
vi.mock("@/features/messages/MessagingInbox", () => ({
  MessagingInbox: ({ initialListing }: { initialListing?: { title: string } | null }) =>
    <div>{initialListing?.title ?? "No preloaded listing"}</div>,
}));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
import MessagesPage from "./page";

beforeEach(() => {
  mocks.createPublicClient.mockReset();
  mocks.loadPublicRentals.mockReset();
  mocks.profile.mockResolvedValue({ data: { role: "renter", is_suspended: false } });
  mocks.redirect.mockReset().mockImplementation((path: string) => { throw new Error(`redirect:${path}`); });
});

it.each([
  ["customer_support", "/support-desk/dashboard"],
  ["verification_officer", "/verification/dashboard"],
  ["admin", "/admin/dashboard"],
  ["landlord", "/landlord/messages"],
])("routes %s away from renter messages", async (role, destination) => {
  mocks.profile.mockResolvedValue({ data: { role, is_suspended: false } });
  await expect(MessagesPage()).rejects.toThrow(`redirect:${destination}`);
});

const listingId = "12345678-1234-4234-8234-123456789abc";
const renderPage = async (listing: string) =>
  renderToStaticMarkup(await MessagesPage({ searchParams: Promise.resolve({ listing }) }));

it("passes the public listing to the inbox for a UUID inquiry", async () => {
  const client = {};
  mocks.createPublicClient.mockReturnValue(client);
  mocks.loadPublicRentals.mockResolvedValue({ status: "ok", rentals: [{ id: listingId, title: "Studio in Cebu" }] });

  expect(await renderPage(listingId)).toContain("Studio in Cebu");
  expect(mocks.loadPublicRentals).toHaveBeenCalledWith(client, listingId);
});

it("keeps the inbox available when the listing preload fails", async () => {
  mocks.createPublicClient.mockReturnValue({});
  mocks.loadPublicRentals.mockRejectedValue(new Error("Lookup unavailable"));
  expect(await renderPage(listingId)).toContain("No preloaded listing");
  expect(mocks.loadPublicRentals).toHaveBeenCalledOnce();
});

it("skips public lookup when the client is absent", async () => {
  expect(await renderPage(listingId)).toContain("No preloaded listing");
  expect(mocks.loadPublicRentals).not.toHaveBeenCalled();
});

it("skips public lookup for a malformed listing ID", async () => {
  expect(await renderPage("invalid")).toContain("No preloaded listing");
  expect(mocks.createPublicClient).not.toHaveBeenCalled();
});
