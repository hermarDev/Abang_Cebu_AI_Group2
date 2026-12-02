import { renderToStaticMarkup } from "react-dom/server";
import { isValidElement, type ReactElement, type ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { METRO_CEBU_CENTER } from "@/components/map/map-geometry";
import { loadPendingVerificationMap } from "./verification-map-data";
import { refreshPendingVerificationMap, SelectedPropertyPreview, VerificationMapCard, VerificationMapList, VerificationPropertyMap } from "./VerificationPropertyMap";
import type { VerificationQueueItem } from "./VerificationQueue";

const { getUserMock, fromMock, redirectMock, notFoundMock } = vi.hoisted(() => ({
  getUserMock: vi.fn(),
  fromMock: vi.fn(),
  redirectMock: vi.fn(() => { throw new Error("NEXT_REDIRECT"); }),
  notFoundMock: vi.fn(() => { throw new Error("NEXT_NOT_FOUND"); }),
}));

vi.mock("next/navigation", () => ({ redirect: redirectMock, notFound: notFoundMock, usePathname: () => "/verification/map" }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth: { getUser: getUserMock }, from: fromMock }) }));
vi.mock("@/lib/profile-avatar", () => ({ signProfileAvatar: async () => null }));
vi.mock("@/features/notifications/NotificationBell", () => ({ NotificationBell: () => null }));
vi.mock("@/components/ui/AccountMenu", () => ({ AccountMenu: () => null }));
vi.mock("@/features/map/AppearanceControls", () => ({ AppearanceControls: () => null }));
vi.mock("@/features/map/useFinderTheme", () => ({ useFinderTheme: () => ({ preference: "system", resolvedTheme: "light", setPreference: () => {} }) }));

const { hooks, map, marker, markerCreated } = vi.hoisted(() => ({
  hooks: {
    active: false,
    stateIndex: 0,
    refIndex: 0,
    states: [] as unknown[],
    refs: [] as { current: unknown }[],
    effects: [] as (() => void | (() => void))[],
  },
  map: { addControl: vi.fn(), on: vi.fn(), once: vi.fn(), off: vi.fn(), flyTo: vi.fn(), remove: vi.fn() },
  marker: { setLngLat: vi.fn().mockReturnThis(), addTo: vi.fn().mockReturnThis(), remove: vi.fn() },
  markerCreated: vi.fn(),
}));

vi.mock("react", async (importOriginal) => {
  const react = await importOriginal<typeof import("react")>();
  return {
    ...react,
    useState: (initial: unknown) => {
      if (!hooks.active) return react.useState(initial);
      const index = hooks.stateIndex++;
      if (!(index in hooks.states)) hooks.states[index] = initial;
      return [hooks.states[index], (value: unknown) => { hooks.states[index] = value; }];
    },
    useRef: (initial: unknown) => {
      if (!hooks.active) return react.useRef(initial);
      return hooks.refs[hooks.refIndex++] ??= { current: initial };
    },
    useEffect: (effect: () => void | (() => void)) => {
      if (hooks.active) hooks.effects.push(effect);
    },
    useMemo: (calculate: () => unknown, deps: React.DependencyList) =>
      hooks.active ? calculate() : react.useMemo(calculate, deps),
    useCallback: (callback: () => unknown, deps: React.DependencyList) =>
      hooks.active ? callback : react.useCallback(callback, deps),
  };
});

vi.mock("maplibre-gl", () => ({
  Map: class { constructor() { return map; } },
  Marker: class { constructor(options: unknown) { markerCreated(options); return marker; } },
  LngLatBounds: class { isEmpty() { return true; } },
  AttributionControl: class {},
  setWorkerUrl: vi.fn(),
}));

vi.mock("./verification-map-data", async (importOriginal) => ({
  ...await importOriginal<typeof import("./verification-map-data")>(),
  loadPendingVerificationMap: vi.fn().mockResolvedValue([]),
}));

const previewItem: VerificationQueueItem = {
  id: "p2",
  title: "Guadalupe House",
  propertyType: "house",
  description: "A two-bedroom home near V. Rama Avenue.",
  streetAddress: "V. Rama Ave",
  barangay: "Guadalupe",
  city: "Cebu City",
  latitude: 10.3157,
  longitude: 123.88537,
  coverPhotoUrl: "https://storage.local/house.jpg",
  photoUrls: ["https://storage.local/house.jpg", "https://storage.local/kitchen.jpg"],
  monthlyRent: 12500,
  landlordName: "Maria Silva",
  landlordAvatarUrl: "https://storage.local/maria.jpg",
  landlordBio: "Local property manager",
  landlordPhone: "+63 917 123 4567",
  submissionDraftId: "draft",
  submissionExpectedRevision: 1,
  submissionOperationId: "op",
  submissionCreatedAt: "date",
  reviewStatus: "pending",
  fieldVerificationStatus: "pending_verification",
};

function findButton(node: ReactNode, label: string): ReactElement<{ onClick?: (event: { stopPropagation: () => void }) => void; children?: ReactNode }> | null {
  if (Array.isArray(node)) {
    for (const child of node) {
      const found = findButton(child, label);
      if (found) return found;
    }
    return null;
  }
  if (!isValidElement(node)) return null;
  const element = node as ReactElement<{ onClick?: (event: { stopPropagation: () => void }) => void; children?: ReactNode }>;
  if (element.type === "button" && element.props.children === label) return element;
  return findButton(element.props.children, label);
}

import VerificationMapPage from "@/app/verification/map/page";

function findMapElement(node: ReactNode, name: string, value: string): ReactElement<Record<string, unknown>> | undefined {
  if (Array.isArray(node)) {
    for (const child of node) {
      const match = findMapElement(child, name, value);
      if (match) return match;
    }
  }
  if (!isValidElement<Record<string, unknown>>(node)) return;
  if (node.props[name] === value) return node;
  return findMapElement(node.props.children as ReactNode, name, value);
}

describe("verification map geolocation", () => {
  function renderMap() {
    hooks.stateIndex = 0;
    hooks.refIndex = 0;
    hooks.effects = [];
    const tree = VerificationPropertyMap({ userId: "user" });
    const container = findMapElement(tree, "aria-label", "Pending properties map");
    (container?.props.ref as { current: unknown }).current = {};
    return tree;
  }

  async function mountMap(getCurrentPosition?: Geolocation["getCurrentPosition"]) {
    hooks.active = true;
    vi.stubGlobal("navigator", getCurrentPosition ? { geolocation: { getCurrentPosition } } : {});
    vi.stubGlobal("document", { documentElement: { classList: { contains: () => false } } });
    renderMap();
    hooks.effects[0]();
    await vi.mocked(loadPendingVerificationMap).mock.results.at(-1)?.value;
    renderMap();
    return hooks.effects[1]();
  }

  function loadMap() {
    expect(map.once).toHaveBeenCalledExactlyOnceWith("load", expect.any(Function));
    map.once.mock.calls[0][1]();
  }

  afterEach(() => {
    hooks.active = false;
    hooks.states = [];
    hooks.refs = [];
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it("requests fresh GPS on load, then updates the blue marker when Locate me is clicked", async () => {
    const getCurrentPosition = vi.fn<Geolocation["getCurrentPosition"]>();
    const cleanup = await mountMap(getCurrentPosition);
    expect(getCurrentPosition).not.toHaveBeenCalled();

    loadMap();
    expect(getCurrentPosition).toHaveBeenCalledExactlyOnceWith(expect.any(Function), expect.any(Function), {
      enableHighAccuracy: true, timeout: 8000, maximumAge: 0,
    });
    const pending = renderMap();
    expect(findMapElement(pending, "aria-label", "Locate me")?.props.disabled).toBe(true);
    expect(findMapElement(pending, "role", "status")?.props.children).toBe("Finding your location…");

    const position = (longitude: number, latitude: number) => ({ coords: { longitude, latitude } }) as GeolocationPosition;
    getCurrentPosition.mock.calls[0][0](position(123.9, 10.3));
    expect(markerCreated).toHaveBeenCalledExactlyOnceWith({ color: "#2563eb" });
    expect(marker.setLngLat).toHaveBeenCalledWith([123.9, 10.3]);
    expect(marker.addTo).toHaveBeenCalledWith(map);
    expect(map.flyTo).toHaveBeenCalledWith({ center: [123.9, 10.3], zoom: 15.5, duration: 500 });

    const locateButton = findMapElement(renderMap(), "aria-label", "Locate me");
    expect(locateButton?.props.disabled).toBe(false);
    (locateButton?.props.onClick as () => void)();
    expect(getCurrentPosition).toHaveBeenCalledTimes(2);
    getCurrentPosition.mock.calls[1][0](position(123.91, 10.31));
    expect(marker.setLngLat).toHaveBeenLastCalledWith([123.91, 10.31]);
    expect(map.flyTo).toHaveBeenLastCalledWith({ center: [123.91, 10.31], zoom: 15.5, duration: 500 });

    (findMapElement(renderMap(), "aria-label", "Locate me")?.props.onClick as () => void)();
    cleanup?.();
    expect(marker.remove).toHaveBeenCalledOnce();
    getCurrentPosition.mock.calls[2][0](position(123.92, 10.32));
    expect(map.flyTo).toHaveBeenCalledTimes(2);
  });

  it.each(["denied", "unavailable"])("falls back to Metro Cebu when geolocation is %s", async (mode) => {
    const getCurrentPosition = vi.fn<Geolocation["getCurrentPosition"]>();
    const cleanup = await mountMap(mode === "denied" ? getCurrentPosition : undefined);
    loadMap();
    if (mode === "denied") getCurrentPosition.mock.calls[0][1]?.({ code: 1 } as GeolocationPositionError);
    expect(map.flyTo).toHaveBeenCalledExactlyOnceWith({ center: METRO_CEBU_CENTER, zoom: 12, duration: 500 });
    expect(markerCreated).not.toHaveBeenCalled();
    const tree = renderMap();
    expect(findMapElement(tree, "role", "status")?.props.children).toContain("Showing Metro Cebu.");
    expect(findMapElement(tree, "aria-label", "Locate me")?.props.disabled).toBe(false);
    cleanup?.();
  });
});

describe("verification map page access", () => {
  it("redirects guests and denies non-verifiers or suspended staff, while allowing active verifiers", async () => {
    getUserMock.mockResolvedValueOnce({ data: { user: null }, error: null });
    await expect(VerificationMapPage()).rejects.toThrow("NEXT_REDIRECT");

    getUserMock.mockResolvedValueOnce({ data: { user: { id: "u1" } }, error: null });
    fromMock.mockReturnValueOnce({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { role: "landlord", is_suspended: false }, error: null }) }) }) });
    await expect(VerificationMapPage()).rejects.toThrow("NEXT_NOT_FOUND");

    getUserMock.mockResolvedValueOnce({ data: { user: { id: "u2" } }, error: null });
    fromMock.mockReturnValueOnce({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { role: "verification_officer", is_suspended: true }, error: null }) }) }) });
    await expect(VerificationMapPage()).rejects.toThrow("NEXT_NOT_FOUND");

    getUserMock.mockResolvedValueOnce({ data: { user: { id: "u3" } }, error: null });
    fromMock.mockReturnValueOnce({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { role: "verification_officer", is_suspended: false, full_name: "Verifier", avatar_url: null }, error: null }) }) }) });
    const html = renderToStaticMarkup(await VerificationMapPage());
    expect(html).toContain("Verification map");
  });
});

describe("verification map list", () => {
  it("provides a collapsible list control", () => {
    const html = renderToStaticMarkup(<VerificationPropertyMap userId="user" />);
    expect(html).toMatch(/<summary[^>]*>.*Pending properties/);
  });
  it("offers a refresh action for a queue that can change", () => {
    const html = renderToStaticMarkup(<VerificationPropertyMap userId="user" />);
    expect(html).toContain("Refresh properties");
  });
  it("bounds the desktop pending list and gives the map a scroll-friendly touch target", () => {
    const html = renderToStaticMarkup(<VerificationPropertyMap userId="user" />);
    expect(html).toContain("lg:max-h-[70dvh] lg:overflow-y-auto");
    expect(html).toContain("touch-pan-y");
  });
  it("keeps an unmappable property accessible with its verification action", () => {
    const item: VerificationQueueItem = { id: "abc", title: "Property", latitude: null, longitude: null, submissionDraftId: "draft", submissionExpectedRevision: 1, submissionOperationId: "op", submissionCreatedAt: "date", reviewStatus: "pending", fieldVerificationStatus: "pending_verification" };
    const html = renderToStaticMarkup(<VerificationMapList items={[item]} selectedId={null} onSelect={() => {}} onOpenVerification={() => {}} />);
    expect(html).toContain("Property");
    expect(html).toContain("Location unavailable");
    expect(html).toContain("Open verification</button>");
    expect(html).not.toContain("propertyId=abc");
  });
  it("renders property type and highlights the selected item in the list", () => {
    const html = renderToStaticMarkup(<VerificationMapList items={[previewItem]} selectedId="p2" onSelect={() => {}} onOpenVerification={() => {}} />);
    expect(html).toContain("House");
    expect(html).toContain('src="https://storage.local/house.jpg"');
    expect(html).toContain("Maria Silva");
    expect(html).toContain('aria-pressed="true"');
    expect(html).toContain("https://www.google.com/maps/dir/?api=1&amp;destination=10.3157%2C123.88537");
  });
  it("renders a verification map card with property details and modal action", () => {
    const html = renderToStaticMarkup(<VerificationMapCard item={previewItem} coLocatedCount={3} onClose={() => {}} onOpenVerification={() => {}} />);
    expect(html).toContain("House");
    expect(html).toContain("Guadalupe House");
    expect(html).toContain("V. Rama Ave, Guadalupe, Cebu City");
    expect(html).toContain('src="https://storage.local/house.jpg"');
    expect(html).toContain('src="https://storage.local/maria.jpg"');
    expect(html).toContain("Maria Silva");
    expect(html).toContain('href="tel:+639171234567"');
    expect(html).toContain("1 of 3 at this pin");
    expect(html).toContain("Open verification</button>");
    expect(html).not.toContain("propertyId=p2");
    expect(html).toContain("https://www.google.com/maps/dir/?api=1&amp;destination=10.3157%2C123.88537");
  });

  it("opens the shared action modal from the map popup button", () => {
    const item: VerificationQueueItem = { id: "pin-1", submissionDraftId: "draft", submissionExpectedRevision: 1, submissionOperationId: "op", submissionCreatedAt: "date", reviewStatus: "pending", fieldVerificationStatus: "pending_verification" };
    const onOpenVerification = vi.fn();
    const button = findButton(
      VerificationMapCard({ item, onOpenVerification }),
      "Open verification",
    );
    const stopPropagation = vi.fn();

    button?.props.onClick?.({ stopPropagation });

    expect(button).not.toBeNull();
    expect(stopPropagation).toHaveBeenCalledOnce();
    expect(onOpenVerification).toHaveBeenCalledWith(item);
  });

  it("opens the shared action modal from the pending list button", () => {
    const item: VerificationQueueItem = { id: "list-1", submissionDraftId: "draft", submissionExpectedRevision: 1, submissionOperationId: "op", submissionCreatedAt: "date", reviewStatus: "pending", fieldVerificationStatus: "pending_verification" };
    const onOpenVerification = vi.fn();
    const button = findButton(
      VerificationMapList({ items: [item], selectedId: null, onSelect: vi.fn(), onOpenVerification }),
      "Open verification",
    );
    const stopPropagation = vi.fn();

    button?.props.onClick?.({ stopPropagation });

    expect(button).not.toBeNull();
    expect(stopPropagation).toHaveBeenCalledOnce();
    expect(onOpenVerification).toHaveBeenCalledWith(item);
  });

  it("clears the pin selection and reloads pending properties after a decision", () => {
    const setItems = vi.fn();
    const setError = vi.fn();
    const setSelectedId = vi.fn();
    const setPopupTarget = vi.fn();
    const setReload = vi.fn();

    refreshPendingVerificationMap({ setItems, setError, setSelectedId, setPopupTarget, setReload });

    expect(setSelectedId).toHaveBeenCalledWith(null);
    expect(setPopupTarget).toHaveBeenCalledWith(null);
    expect(setError).toHaveBeenCalledWith(null);
    expect(setItems).toHaveBeenCalledWith(null);
    expect(setReload.mock.calls[0][0](6)).toBe(7);
  });
});

describe("selected property preview", () => {
  it("renders the photo strip with dialog triggers, property details, and landlord contact", () => {
    const html = renderToStaticMarkup(<SelectedPropertyPreview item={previewItem} onOpenVerification={() => {}} />);
    expect(html).toContain('aria-label="Selected property preview"');
    expect(html).toContain('aria-label="View photo 1 of 2" aria-haspopup="dialog"');
    expect(html).toContain('aria-label="View photo 2 of 2" aria-haspopup="dialog"');
    expect(html).toContain('src="https://storage.local/kitchen.jpg"');
    expect(html).toContain("₱12,500 / mo");
    expect(html).toContain("A two-bedroom home near V. Rama Avenue.");
    expect(html).toContain("V. Rama Ave, Guadalupe, Cebu City");
    expect(html).toContain("10.31570, 123.88537");
    expect(html).toContain('src="https://storage.local/maria.jpg"');
    expect(html).toContain("Local property manager");
    expect(html).toContain('href="tel:+639171234567"');
    expect(html).toContain("Call +63 917 123 4567");
    expect(html).toContain("Open verification");
    expect(html).toContain("Directions (opens Google Maps)");
  });

  it("shows clear fallbacks for missing media, phone, and coordinates", () => {
    const item = { ...previewItem, photoUrls: undefined, landlordAvatarUrl: null, landlordPhone: null, latitude: null };
    const html = renderToStaticMarkup(<SelectedPropertyPreview item={item} onOpenVerification={() => {}} />);
    expect(html).toContain("No photos uploaded");
    expect(html).toContain("No phone on file");
    expect(html).toContain(">MS</div>");
    expect(html).toContain("Location unavailable");
    expect(html).not.toContain("tel:");
    expect(html).not.toContain("Directions");
  });
});
