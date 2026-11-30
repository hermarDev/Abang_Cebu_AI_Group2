import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { HelpCenterClient } from "./HelpCenterClient";
import {
  getHelpFaqItemsForRole,
  HELP_FAQ_ITEMS,
  HELP_FAQ_ROLES,
} from "@/lib/support/constants";

function faq(id: string) {
  const item = HELP_FAQ_ITEMS.find((candidate) => candidate.id === id);
  if (!item) throw new Error(`Missing help guide: ${id}`);
  return item;
}

describe("HelpCenterClient", () => {
  it("renders header with back link, backLabel, and Contact Support link to /support", () => {
    const html = renderToStaticMarkup(
      <HelpCenterClient backHref="/" backLabel="Back to map" />
    );

    expect(html).toContain('href="/"');
    expect(html).toContain("Back to map");
    expect(html).toContain('href="/support"');
    expect(html).toContain("Contact support");
  });

  it("contains no inline mailto links anywhere in the rendered markup", () => {
    const html = renderToStaticMarkup(
      <HelpCenterClient backHref="/" backLabel="Back to map" />
    );

    expect(html).not.toContain("mailto:");
  });

  it("renders searchable FAQ input with leading search icon, clear button markup, and aria-live polite count", () => {
    const landlordFaqs = getHelpFaqItemsForRole("landlord");
    const html = renderToStaticMarkup(
      <HelpCenterClient backHref="/landlord/dashboard" backLabel="Back to workspace" userRole="landlord" />
    );

    expect(html).toContain('placeholder="Search guides, questions, or keywords…');
    expect(html).toContain('aria-label="Search help articles"');
    expect(html).toContain('aria-live="polite"');
    expect(html).toContain(`${landlordFaqs.length} articles`);
  });

  it("renders only role-relevant category filter chips with aria-pressed state", () => {
    const html = renderToStaticMarkup(
      <HelpCenterClient backHref="/" backLabel="Back to map" userRole="renter" />
    );

    expect(html).toContain("All topics");
    expect(html).toContain("Finding rentals");
    expect(html).toContain("Messaging &amp; safety");
    expect(html).not.toContain("For landlords");
    expect(html).not.toContain("Field verification");
    expect(html).not.toContain("Admin tools");
    expect(html).not.toContain("/admin/");
    expect(html).not.toContain("/verification/");

    // Default category 'all' should be pressed
    expect(html).toContain('aria-pressed="true"');
    expect(html).toContain('aria-pressed="false"');
    expect(html).toMatch(/aria-pressed="true"[^>]*>All topics<\/button>/);
    expect(html).toMatch(/aria-pressed="false"[^>]*>Finding rentals<\/button>/);
  });

  it("exposes For my role and All roles filters only to active admins", () => {
    const landlordHtml = renderToStaticMarkup(
      <HelpCenterClient backHref="/landlord/dashboard" backLabel="Back to workspace" userRole="landlord" />
    );
    expect(landlordHtml).not.toContain('aria-label="Filter guides by role"');
    expect(landlordHtml).not.toContain("Admin tools");
    expect(landlordHtml).not.toContain("Field verification");

    const adminHtml = renderToStaticMarkup(
      <HelpCenterClient backHref="/admin/dashboard" backLabel="Back to admin workspace" userRole="admin" />
    );
    expect(adminHtml).toContain('aria-label="Filter guides by role"');
    expect(adminHtml).toMatch(/aria-pressed="true" aria-controls="faq-list"[^>]*>\s*For my role/);
    expect(adminHtml).toMatch(/aria-pressed="false" aria-controls="faq-list"[^>]*>\s*All roles/);
    expect(adminHtml).toContain('id="faq-list"');
  });

  it("filters the FAQ data by all six supported roles", () => {
    for (const role of HELP_FAQ_ROLES) {
      const guides = getHelpFaqItemsForRole(role);
      expect(guides.length).toBeGreaterThan(0);
      expect(guides.every((item) => item.roles.includes(role))).toBe(true);
    }

    expect(getHelpFaqItemsForRole("landlord").map(({ id }) => id)).toContain("landlord-submit-property");
    expect(getHelpFaqItemsForRole("verification_officer").map(({ id }) => id)).toContain("fvo-site-inspection");
    expect(getHelpFaqItemsForRole("customer_support").map(({ id }) => id)).toContain("support-desk-tickets");
    expect(getHelpFaqItemsForRole("admin").map(({ id }) => id)).toContain("admin-support");
  });

  it("renders accessible accordion list with proper native aria attributes", () => {
    const guestFaqs = getHelpFaqItemsForRole("guest");
    const html = renderToStaticMarkup(
      <HelpCenterClient backHref="/" backLabel="Back to map" />
    );

    for (const faq of guestFaqs) {
      const triggerId = `faq-trigger-${faq.id}`;
      const panelId = `faq-panel-${faq.id}`;

      expect(html).toContain(`id="${triggerId}"`);
      expect(html).toContain(`aria-controls="${panelId}"`);
      expect(html).toContain(`aria-expanded="false"`);
      expect(html).toContain(`id="${panelId}"`);
      expect(html).toContain(`aria-labelledby="${triggerId}"`);
      expect(html).toContain('role="region"');
      expect(html).toContain(faq.question);
    }
  });

  it("renders Expand all toggle button", () => {
    const html = renderToStaticMarkup(
      <HelpCenterClient backHref="/" backLabel="Back to map" />
    );

    expect(html).toContain("Expand all");
  });

  it("gives guests rental and support links without a landlord submission link", () => {
    const html = renderToStaticMarkup(
      <HelpCenterClient backHref="/" backLabel="Back to map" />
    );

    expect(html).toContain('href="/"');
    expect(html).toContain('href="/support"');
    expect(html).not.toContain('href="/list-property"');
  });

  it.each([
    ["landlord", "/landlord/dashboard", "/landlord/properties", "/landlord/messages", "/notifications"],
    ["verification_officer", "/verification/dashboard", "/verification/queue", "/verification/map", "/notifications"],
    ["customer_support", "/support-desk/dashboard", "/support-desk/tickets", "/account", "/notifications"],
    ["admin", "/admin/dashboard", "/admin/reviews", "/admin/accounts", "/admin/audit"],
  ])("shows %s role-specific quick guidance", (role, ...hrefs) => {
    const html = renderToStaticMarkup(
      <HelpCenterClient backHref="/role-workspace" backLabel="Back to workspace" userRole={role} />
    );

    for (const href of hrefs) expect(html).toContain(`href="${href}"`);
    expect(html).not.toContain('href="/"');
    expect(html).not.toContain('href="/list-property"');
    expect(html).toContain('href="/role-workspace"');
  });

  it("does not send renters, guests, or suspended landlords to listing creation", () => {
    const renter = renderToStaticMarkup(
      <HelpCenterClient backHref="/" backLabel="Back to map" userRole="renter" />
    );
    const guest = renderToStaticMarkup(
      <HelpCenterClient backHref="/" backLabel="Back to map" userRole="guest" />
    );
    const suspendedLandlord = renderToStaticMarkup(
      <HelpCenterClient backHref="/" backLabel="Back to map" userRole="landlord" isSuspended />
    );

    expect(renter).not.toContain('href="/list-property"');
    expect(guest).not.toContain('href="/list-property"');
    expect(suspendedLandlord).not.toContain('href="/list-property"');
    expect(suspendedLandlord).toContain('href="/support"');
    expect(suspendedLandlord).not.toContain('href="/landlord/dashboard"');
  });

  it("documents the corrected search, submission, status, and support workflows", () => {
    expect(faq("search-map-filters").answer).toContain("The map radius is a separate control");
    expect(faq("search-map-filters").answer).toContain("Search this area");
    expect(faq("landlord-submit-property").answer).toContain("Photos are optional but recommended");
    expect(faq("landlord-submit-property").answer).toContain("Permit evidence supports multiple document types");
    expect(faq("landlord-submit-property").answer).toContain("Field Verification Officer (FVO) inspection and Admin review");
    expect(faq("landlord-review-statuses").question).toContain("Under review and Published");
    expect(faq("landlord-review-statuses").answer).toContain("units marked unavailable are excluded from map search");
    for (const status of ["Open", "In progress", "Awaiting landlord", "Escalated", "Resolved", "Closed", "Low", "Normal", "High", "Urgent"]) {
      expect(faq("support-desk-tickets").answer).toContain(status);
    }
    expect(faq("support-attribution").answer).toContain("request a landlord response, resolve a case, or escalate it to Admin");
    expect(faq("support-attribution").answer).not.toContain("one business day");
  });

  it("includes the requested role workspace routes in searchable guides", () => {
    const guideText = HELP_FAQ_ITEMS.map((item) => `${item.question} ${item.answer} ${item.keywords.join(" ")}`).join(" ");

    for (const route of [
      "/landlord/dashboard", "/landlord/properties", "/landlord/map", "/landlord/messages",
      "/verification/dashboard", "/verification/queue", "/verification/map",
      "/support-desk/dashboard", "/support-desk/tickets",
      "/admin/dashboard", "/admin/reviews", "/admin/accounts", "/admin/reports", "/admin/audit", "/admin/support",
      "/account", "/notifications", "/register",
    ]) {
      expect(guideText).toContain(route);
    }
  });

  it("applies landlord mobile safe-area bottom clearance when isLandlordMobile is true", () => {
    const landlordHtml = renderToStaticMarkup(
      <HelpCenterClient
        backHref="/landlord/dashboard"
        backLabel="Back to workspace"
        userRole="landlord"
        isLandlordMobile={true}
      />
    );

    expect(landlordHtml).toContain("pb-[calc(5rem+env(safe-area-inset-bottom))]");

    const defaultHtml = renderToStaticMarkup(
      <HelpCenterClient backHref="/" backLabel="Back to map" isLandlordMobile={false} />
    );

    expect(defaultHtml).not.toContain("pb-[calc(5rem+env(safe-area-inset-bottom))]");
    expect(defaultHtml).toContain("pb-16");
  });
});
