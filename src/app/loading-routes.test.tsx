import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import AdminAccountsLoading from "./admin/accounts/loading";
import AdminAuditLoading from "./admin/audit/loading";
import AdminDashboardLoading from "./admin/dashboard/loading";
import AdminReportsLoading from "./admin/reports/loading";
import AdminReviewsLoading from "./admin/reviews/loading";
import AdminSupportLoading from "./admin/support/loading";
import AuthLoginLoading from "./(auth)/login/loading";
import AuthRegisterLoading from "./(auth)/register/loading";
import AuthResetLoading from "./(auth)/reset-password/loading";
import AuthLogoutLoading from "./auth/logout/loading";
import FinderLoading from "./(finder)/loading";
import FinderMapLoading from "./(finder)/map/loading";
import RootLoading from "./loading";
import HelpLoading from "./help/loading";
import SupportDeskDashboardLoading from "./support-desk/dashboard/loading";
import SupportDeskTicketsLoading from "./support-desk/tickets/loading";
import VerificationDashboardLoading from "./verification/dashboard/loading";
import VerificationMapLoading from "./verification/map/loading";
import VerificationQueueLoading from "./verification/queue/loading";

const workspaceLoadings = [
  ["verification map", VerificationMapLoading, "Loading verification map"],
  ["verification queue", VerificationQueueLoading, "Loading verification queue"],
  ["verification dashboard", VerificationDashboardLoading, "Loading verification dashboard"],
  ["support dashboard", SupportDeskDashboardLoading, "Loading support desk"],
  ["support tickets", SupportDeskTicketsLoading, "Loading support tickets"],
  ["admin accounts", AdminAccountsLoading, "Loading accounts"],
  ["admin audit", AdminAuditLoading, "Loading audit log"],
  ["admin reports", AdminReportsLoading, "Loading reports"],
  ["admin reviews", AdminReviewsLoading, "Loading listing reviews"],
  ["admin dashboard", AdminDashboardLoading, "Loading admin dashboard"],
  ["admin support", AdminSupportLoading, "Loading support tickets"],
] as const;

describe("workspace loading routes", () => {
  it.each(workspaceLoadings)("renders the workspace shell for %s", (_name, Loading, label) => {
    const html = renderToStaticMarkup(<Loading />);

    expect(html).toContain(`aria-label="${label}"`);
    expect(html).toContain("lg:grid-cols-[248px_minmax(0,1fr)]");
    expect(html).toContain("min-h-16");
    expect(html).toContain('aria-label="Workspace content"');
  });
});

describe("finder loading routes", () => {
  it.each([FinderLoading, FinderMapLoading])("renders a full-screen map, filters, and results sheet", (Loading) => {
    const html = renderToStaticMarkup(<Loading />);

    expect(html).toContain('aria-label="Loading rentals map"');
    expect(html).toContain("h-[100dvh]");
    expect(html).toContain("grid-cols-2");
    expect(html).toContain("lg:w-[22.5rem]");
    expect(html).toContain("bottom-0");
  });
});

it("matches the expanded Help Center layout and includes its support banner", () => {
  const html = renderToStaticMarkup(<HelpLoading />);

  expect(html).toContain("Loading Help Center…");
  expect(html).toContain("sm:grid-cols-2");
  expect(html).toContain('aria-label="Loading support banner"');
  expect(html).toContain("h-11 w-40 rounded-lg");
});

describe("auth loading routes", () => {
  it.each([
    [AuthLoginLoading, "Loading sign in"],
    [AuthRegisterLoading, "Loading registration"],
    [AuthResetLoading, "Loading password reset"],
    [AuthLogoutLoading, "Loading sign out"],
  ] as const)("renders a centered auth card for %s", (Loading, label) => {
    const html = renderToStaticMarkup(<Loading />);

    expect(html).toContain(`aria-label="${label}"`);
    expect(html).toContain("place-items-center");
    expect(html).toContain("max-w-lg");
  });

  it("uses form fields for account access and compact actions for logout", () => {
    const login = renderToStaticMarkup(<AuthLoginLoading />);
    const logout = renderToStaticMarkup(<AuthLogoutLoading />);

    expect(login).toContain("h-11 w-full rounded-lg");
    expect(logout).toContain("h-11 w-28 rounded-lg");
    expect(logout).not.toContain("h-11 w-full rounded-lg");
  });
});

it("keeps the root fallback minimal", () => {
  const html = renderToStaticMarkup(<RootLoading />);

  expect(html).toContain('aria-label="Loading page"');
  expect(html).not.toContain("grid-cols-3");
  expect(html).not.toContain("grid grid-cols-2");
});
