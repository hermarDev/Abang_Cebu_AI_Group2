import { isValidElement, type ReactElement, type ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const hooks = vi.hoisted(() => ({
  cursor: 0,
  values: [] as unknown[],
  refCursor: 0,
  refs: [] as Array<{ current: unknown }>,
  push: vi.fn(),
  refresh: vi.fn(),
  save: vi.fn(),
}));

vi.mock("react", async (importOriginal) => {
  const react = await importOriginal<typeof import("react")>();
  return {
    ...react,
    useState: (initial: unknown) => {
      const index = hooks.cursor++;
      if (!(index in hooks.values)) hooks.values[index] = typeof initial === "function" ? (initial as () => unknown)() : initial;
      const set = (value: unknown) => {
        hooks.values[index] = typeof value === "function" ? (value as (current: unknown) => unknown)(hooks.values[index]) : value;
      };
      return [hooks.values[index], set];
    },
    useEffect: () => {},
    useRef: (initial: unknown) => {
      const index = hooks.refCursor++;
      hooks.refs[index] ??= { current: initial };
      return hooks.refs[index];
    },
  };
});
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: hooks.push, refresh: hooks.refresh }) }));
vi.mock("@/components/ui/AppToaster", () => ({ notify: vi.fn() }));
vi.mock("@/features/map/useFinderTheme", () => ({ useFinderTheme: () => ({ resolvedTheme: "light" }) }));
vi.mock("@/components/map/MapSearch", () => ({ default: () => null }));
vi.mock("@/components/map/MapCanvasLoader", () => ({ default: () => null }));
vi.mock("./draft-retry-store", () => ({ BrowserDraftIntentRepository: class { async listPending() { return []; } } }));
vi.mock("./draft-save-client", () => ({ executeDraftSave: hooks.save }));

import { notify } from "@/components/ui/AppToaster";
import { ListPropertyForm, getRentOutlierWarning } from "./ListPropertyForm";
import { PermitUploadSection, PropertyPhotosSection } from "./PropertyMediaSections";
import { ListingProgress, ListingReview } from "./listing-form-sections";

type Element = ReactElement<Record<string, unknown>>;
const fields: Record<string, string> = {};
let formProps: Partial<React.ComponentProps<typeof ListPropertyForm>> = {};

// Minimal stand-in for the <form> DOM node: every step panel is valid and fields read from `fields`.
const fakeForm = {
  scrollIntoView: () => {},
  elements: { namedItem: () => null },
  querySelectorAll: () => [],
  querySelector: (selector: string) => {
    if (selector.startsWith("[data-step-panel")) return { querySelector: () => null };
    const name = /\[name="(\w+)"\]/.exec(selector)?.[1];
    return name ? { value: fields[name] ?? "" } : null;
  },
};

function listingSectionChildren(element: Element): ReactNode {
  if (element.type === ListingProgress) {
    return ListingProgress(element.props as Parameters<typeof ListingProgress>[0]);
  }
  if (element.type === ListingReview) {
    return ListingReview(element.props as Parameters<typeof ListingReview>[0]);
  }
  return element.props.children as ReactNode;
}

function walk(node: ReactNode, visit: (element: Element) => void) {
  if (Array.isArray(node)) { node.forEach((child) => walk(child, visit)); return; }
  if (!isValidElement<Record<string, unknown>>(node)) return;
  visit(node);
  walk(listingSectionChildren(node), visit);
  if (node.type === PropertyPhotosSection) {
    walk(PropertyPhotosSection(node.props as Parameters<typeof PropertyPhotosSection>[0]), visit);
  } else if (node.type === PermitUploadSection) {
    walk(PermitUploadSection(node.props as Parameters<typeof PermitUploadSection>[0]), visit);
  }
}
function text(node: ReactNode): string {
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(text).join("");
  return isValidElement<Record<string, unknown>>(node) ? text(listingSectionChildren(node)) : "";
}
function render() {
  hooks.cursor = 0;
  hooks.refCursor = 0;
  const tree = ListPropertyForm({ userId: "landlord-a", ...formProps });
  walk(tree, (el) => { if (el.type === "form") (el.props.ref as { current: unknown }).current = fakeForm; });
  return tree;
}
function find(match: (el: Element) => boolean) {
  let found: Element | undefined;
  walk(render(), (el) => { if (!found && match(el)) found = el; });
  if (!found) throw new Error("element not found");
  return found;
}
const button = (label: string) => find((el) => el.type === "button" && text(el.props.children as ReactNode).trim() === label);
const settle = async () => { for (let i = 0; i < 5; i++) await new Promise<void>((resolve) => setImmediate(resolve)); };

async function reachReviewStep() {
  (find((el) => el.props.name === "permitNotRequiredConfirmed").props.onChange as (event: unknown) => void)({ target: { checked: true } });
  // Pick a map location (reverse lookup fails in the stub, which keeps the pin).
  await (find((el) => typeof el.props.onSelect === "function").props.onSelect as (place: unknown) => Promise<void>)({ id: "p", name: "Pin", detail: "", coordinates: [123.9, 10.3] });
  await settle();
  for (let i = 0; i < 4; i++) (find((el) => el.type === "button" && text(el.props.children as ReactNode).startsWith("Continue")).props.onClick as () => void)();
  expect(text(render())).toContain("Step 5 of 5");
}

let submissions: Array<{ operationId: string; draftId: string; expectedRevision: number }>;
let submitReplies: Array<{ status: number; body: unknown }>;

beforeEach(() => {
  formProps = {};
  hooks.values = [];
  hooks.refs = [];
  hooks.push.mockReset();
  hooks.refresh.mockReset();
  hooks.save.mockReset();
  vi.mocked(notify).mockReset();
  Object.assign(fields, { title: "Lahug studio", description: "A quiet studio near the university campus.", propertyType: "apartment", rentalType: "private_room", price: "12000", barangay: "Lahug", city: "Cebu City" });
  submissions = [];
  submitReplies = [];
  // node test env: the form's instanceof checks only need the constructors to exist.
  for (const name of ["HTMLInputElement", "HTMLTextAreaElement", "HTMLSelectElement"]) vi.stubGlobal(name, class {});
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    if (url === "/api/landlord/properties") {
      submissions.push(JSON.parse(String(init?.body)));
      const reply = submitReplies.shift() ?? { status: 200, body: { propertyId: "prop-1", status: "pending" } };
      return { ok: reply.status < 400, status: reply.status, json: async () => reply.body };
    }
    if (url === "/api/property-drafts") return { ok: true, json: async () => ({ drafts: [] }) };
    return { ok: false, status: 503, json: async () => ({}) };
  }));
});

describe("ListPropertyForm", () => {
  it("renders the first step fields and step navigation", () => {
    const names: unknown[] = [];
    walk(render(), (el) => { if (el.props.name) names.push(el.props.name); });
    expect(names).toEqual(expect.arrayContaining(["title", "description", "propertyType", "rentalType", "price", "tenantPolicy"]));
    expect(text(render())).toContain("Step 1 of 5");
    expect(find((el) => el.props["aria-label"] === "Step 1: Property details").props["aria-current"]).toBe("step");
    expect(button("Save draft")).toBeTruthy();
  });

  it("shows completed-step checkmarks, section Edit buttons and the pending review callout", async () => {
    await reachReviewStep();
    const tree = render();
    expect(find((el) => el.props["aria-label"] === "Edit property details")).toBeTruthy();
    for (const label of ["Edit location", "Edit amenities and photos", "Edit business permit"]) expect(find((el) => el.props["aria-label"] === label)).toBeTruthy();
    expect(text(tree)).toContain("What happens next:");
    expect(text(tree)).toContain("pending review");
    let checks = 0;
    walk(tree, (el) => { if (el.props["aria-label"]?.toString().startsWith("Step ")) walk(el.props.children as ReactNode, (c) => { if (c.props.size === 13) checks++; }); });
    expect(checks).toBe(4);
    (find((el) => el.props["aria-label"] === "Edit location").props.onClick as () => void)();
    expect(text(render())).toContain("Step 2 of 5");
  });

  it("renders the interactive drag-and-drop photo dropzone with accessible label", () => {
    const dropzone = find((el) => el.props["aria-label"] === "Drag and drop photo upload area");
    expect(dropzone).toBeTruthy();
    expect(typeof dropzone.props.onDragOver).toBe("function");
    expect(typeof dropzone.props.onDrop).toBe("function");
    const input = find((el) => el.props.name === "propertyPhotos");
    expect(input.props.accept).toBe("image/jpeg,image/png,image/webp");
  });

  it("auto-saves unsaved edits and submits the new revision in one click", async () => {
    hooks.save.mockResolvedValueOnce({ draftId: "draft-1", revision: 2 }).mockResolvedValueOnce({ draftId: "draft-1", revision: 3 });
    await reachReviewStep();
    (button("Save draft").props.onClick as () => void)();
    await settle();
    expect(notify).toHaveBeenCalledWith("success", "property-draft-save", "Draft saved.");

    fields.title = "Newer listing title";
    (button("Submit listing for review").props.onClick as () => void)();
    await settle();

    expect(hooks.save).toHaveBeenCalledTimes(2);
    expect(hooks.save.mock.calls[1][0]).toMatchObject({ draftId: "draft-1", revision: 2, values: { title: "Newer listing title" } });
    expect(submissions).toEqual([expect.objectContaining({ draftId: "draft-1", expectedRevision: 3 })]);
    expect(notify).toHaveBeenCalledWith("success", "property-submission", "Listing submitted for review. Status: pending.");
    expect(hooks.refresh).toHaveBeenCalledTimes(1);
    expect(hooks.push).toHaveBeenCalledWith("/landlord/map?selected=prop-1");
  });

  it("retries a 503 submission without re-saving and with the same operation ID", async () => {
    hooks.save.mockResolvedValueOnce({ draftId: "draft-1", revision: 2 });
    submitReplies.push({ status: 503, body: { error: "Temporary network failure" } });
    await reachReviewStep();

    (button("Submit listing for review").props.onClick as () => void)();
    await settle();
    expect(notify).toHaveBeenCalledWith("error", "property-submission", "Submission could not be confirmed. Your draft was kept; retry when ready.");
    expect(hooks.push).not.toHaveBeenCalled();

    (button("Submit listing for review").props.onClick as () => void)();
    await settle();
    expect(hooks.save).toHaveBeenCalledTimes(1);
    expect(submissions).toHaveLength(2);
    expect(submissions[1].operationId).toBe(submissions[0].operationId);
    expect(submissions[1]).toMatchObject({ draftId: "draft-1", expectedRevision: 2 });
    expect(hooks.push).toHaveBeenCalledWith("/landlord/map?selected=prop-1");
  });

  it("handles HTTP 409 already submitted gracefully with a toast and redirects to /landlord/properties", async () => {
    hooks.save.mockResolvedValueOnce({ draftId: "draft-1", revision: 2 });
    submitReplies.push({ status: 409, body: { error: "This draft revision was already submitted.", code: "already_submitted" } });
    await reachReviewStep();

    (button("Submit listing for review").props.onClick as () => void)();
    await settle();

    expect(notify).toHaveBeenCalledWith("success", "property-submission", "Submission already received");
    expect(hooks.refresh).toHaveBeenCalledTimes(1);
    expect(hooks.push).toHaveBeenCalledWith("/landlord/properties");
    expect(button("Saving…")).toBeTruthy();
  });

  it("renders multi-unit inputs and saves units in draft payload for boarding_house", async () => {
      fields.propertyType = "boarding_house";
      fields.price = "4500";
      hooks.save.mockResolvedValueOnce({ draftId: "draft-bh", revision: 1 });
      // propertyType is the 27th useState (index 26, 0-indexed from first useState at line 140)
      hooks.values[26] = "boarding_house";
      render();
      const select = find((el) => el.props.name === "propertyType");
      (select.props.onChange as (event: unknown) => void)({ target: { value: "boarding_house" } });
      await settle();

      const unitCountInput = find((el) => el.props.name === "unitCount");
    expect(unitCountInput).toBeTruthy();
    (unitCountInput.props.onChange as (event: unknown) => void)({ target: { value: "3" } });
    await settle();

    const renderedText = text(render());
    expect(renderedText).toContain("Room 1");
    expect(renderedText).toContain("Room 2");
    expect(renderedText).toContain("Room 3");

    (button("Save draft").props.onClick as () => void)();
    await settle();
    expect(hooks.save).toHaveBeenCalledWith(
      expect.objectContaining({
        values: expect.objectContaining({
          units: expect.arrayContaining([
            expect.objectContaining({ unitNumber: "Room 1" }),
            expect.objectContaining({ unitNumber: "Room 2" }),
            expect.objectContaining({ unitNumber: "Room 3" }),
          ]),
        }),
      }),
      expect.anything()
    );
  });

  it("handles HTTP 409 draft conflict by remaining on form without redirecting", async () => {
    hooks.save.mockResolvedValueOnce({ draftId: "draft-1", revision: 2 });
    submitReplies.push({ status: 409, body: { error: "This draft changed or was already submitted. Reload the draft before submitting.", code: "draft_conflict" } });
    await reachReviewStep();

    (button("Submit listing for review").props.onClick as () => void)();
    await settle();

    expect(notify).toHaveBeenCalledWith("error", "property-submission", "This draft changed or was already submitted. Reload the draft before submitting.");
    expect(hooks.push).not.toHaveBeenCalled();
  });

  it("redirects revisions to /landlord/properties on successful submission and keeps saving=true", async () => {
    formProps = { restoreTarget: { draftId: "draft-rev-1", revision: "2" } };
    hooks.save.mockResolvedValueOnce({ draftId: "draft-rev-1", revision: 2 });
    submitReplies.push({ status: 200, body: { propertyId: "prop-rev-1", status: "pending" } });
    await reachReviewStep();

    (button("Submit listing for review").props.onClick as () => void)();
    await settle();

    expect(notify).toHaveBeenCalledWith("success", "property-submission", "Listing submitted for review. Status: pending.");
    expect(hooks.refresh).toHaveBeenCalledTimes(1);
    expect(hooks.push).toHaveBeenCalledWith("/landlord/properties");
    expect(button("Saving…")).toBeTruthy();
  });

  it("adapts bathroom fields based on rentalType and auto-assigns private for entire_place", async () => {
    fields.rentalType = "entire_place";
    fields.bathrooms = "2";
    // Change unit type via the select onChange to update React state
    (find((el) => el.props.name === "rentalType").props.onChange as (event: unknown) => void)({ target: { value: "entire_place" } });
    (find((el) => el.props.name === "bathrooms").props.onChange as (event: unknown) => void)({ target: { value: "2" } });

    // Step 3 should not have bathroomType select for entire place
    let foundBathroomType: Element | undefined;
    walk(render(), (el) => { if (el.props.name === "bathroomType") foundBathroomType = el; });
    expect(foundBathroomType).toBeUndefined();

    hooks.save.mockResolvedValueOnce({ draftId: "draft-entire", revision: 2 });
    await reachReviewStep();

    // Verify Review step shows Bathrooms count
    const reviewTree = render();
    expect(text(reviewTree)).toContain("Bathrooms");
    expect(text(reviewTree)).toContain("2 bathrooms");

    // Click Save draft to verify payload
    (button("Save draft").props.onClick as () => void)();
    await settle();

    expect(hooks.save).toHaveBeenCalledWith(
      expect.objectContaining({
        values: expect.objectContaining({
          rentalType: "entire_place",
          bathroomType: "private",
        }),
      }),
      expect.anything()
    );
  });

  it("renders Bathroom access select with descriptive options for room rentals", () => {
    fields.rentalType = "private_room";
    (find((el) => el.props.name === "rentalType").props.onChange as (event: unknown) => void)({ target: { value: "private_room" } });

    const tree = render();
    expect(text(tree)).toContain("Bathroom access");
    const select = find((el) => el.props.name === "bathroomType");
    expect(select).toBeTruthy();
    expect(text(select)).toContain("Private (own bathroom / en-suite)");
    expect(text(select)).toContain("Shared (common bathroom / CR)");
  });

  it("shows non-blocking outlier rent confirmation by unit basis without blocking submission", async () => {
    expect(getRentOutlierWarning("bedspace", "50000")).toContain("unusually high for a bedspace");
    expect(getRentOutlierWarning("entire_place", "900")).toContain("unusually low for an entire place");
    expect(getRentOutlierWarning("private_room", "8000")).toBeNull();

    fields.rentalType = "bedspace";
    fields.price = "50000";
    (find((el) => el.props.name === "rentalType").props.onChange as (event: unknown) => void)({ target: { value: "bedspace" } });
    (find((el) => el.props.name === "price").props.onChange as (event: unknown) => void)({ target: { value: "50000" } });
    expect(text(render())).toContain("unusually high for a bedspace (per bed)");

    hooks.save.mockResolvedValueOnce({ draftId: "draft-outlier", revision: 2 });
    await reachReviewStep();
    expect(text(render())).toContain("unusually high for a bedspace (per bed)");
    (button("Submit listing for review").props.onClick as () => void)();
    await settle();
    expect(submissions).toHaveLength(1);
  });

  it("sets standard address autocomplete tokens on location address inputs", () => {
    expect(find((el) => el.props.name === "address").props.autoComplete).toBe("street-address");
    expect(find((el) => el.props.name === "barangay").props.autoComplete).toBe("address-level3");
    expect(find((el) => el.props.name === "city").props.autoComplete).toBe("address-level2");
  });

  it("makes all five step headings programmatically focusable with tabIndex=-1", () => {
    for (const id of [
      "property-details-heading",
      "property-location-heading",
      "property-amenities-heading",
      "business-permit-heading",
      "listing-review-heading",
    ]) {
      const heading = find((el) => el.type === "h2" && el.props.id === id);
      expect(heading.props.tabIndex).toBe(-1);
    }
  });

  it("focuses and scrolls the target step heading into view via requestAnimationFrame on Continue, Back, and jumpToStep", async () => {
    const focused: Array<{ id: string; options: unknown }> = [];
    const headingScrolled: Array<{ id: string; options: unknown }> = [];
    const raf = vi.fn((cb: FrameRequestCallback) => {
      cb(0);
      return 1;
    });
    const formScrollIntoView = vi.spyOn(fakeForm, "scrollIntoView");
    vi.stubGlobal("requestAnimationFrame", raf);
    vi.stubGlobal("document", {
      getElementById: (id: string) => ({
        focus: (options?: unknown) => {
          focused.push({ id, options });
        },
        scrollIntoView: (options?: unknown) => {
          headingScrolled.push({ id, options });
        },
      }),
    });

    try {
      // Continue: Step 0 -> Step 1
      (find((el) => el.type === "button" && text(el.props.children as ReactNode).startsWith("Continue")).props.onClick as () => void)();
      expect(raf).toHaveBeenCalledTimes(1);
      expect(focused.at(-1)).toEqual({ id: "property-location-heading", options: { preventScroll: true } });
      expect(headingScrolled.at(-1)).toEqual({ id: "property-location-heading", options: { block: "start" } });
      expect(formScrollIntoView).not.toHaveBeenCalled();

      // Back: Step 1 -> Step 0
      (find((el) => el.type === "button" && text(el.props.children as ReactNode).trim() === "Back").props.onClick as () => void)();
      expect(raf).toHaveBeenCalledTimes(2);
      expect(focused.at(-1)).toEqual({ id: "property-details-heading", options: { preventScroll: true } });
      expect(headingScrolled.at(-1)).toEqual({ id: "property-details-heading", options: { block: "start" } });

      // jumpToStep forward: Step 0 -> Step 1 via step progress button
      (find((el) => el.props["aria-label"] === "Step 2: Location").props.onClick as () => void)();
      expect(raf).toHaveBeenCalledTimes(3);
      expect(focused.at(-1)).toEqual({ id: "property-location-heading", options: { preventScroll: true } });
      expect(headingScrolled.at(-1)).toEqual({ id: "property-location-heading", options: { block: "start" } });

      // jumpToStep backward: Step 1 -> Step 0 via step progress button
      (find((el) => el.props["aria-label"] === "Step 1: Property details").props.onClick as () => void)();
      expect(raf).toHaveBeenCalledTimes(4);
      expect(focused.at(-1)).toEqual({ id: "property-details-heading", options: { preventScroll: true } });
      expect(headingScrolled.at(-1)).toEqual({ id: "property-details-heading", options: { block: "start" } });
    } finally {
      formScrollIntoView.mockRestore();
      vi.unstubAllGlobals();
    }
  });
});
