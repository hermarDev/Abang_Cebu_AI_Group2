import { readFileSync } from "node:fs";
import { LngLatBounds, Map as MapLibreMap, Marker, Popup } from "maplibre-gl";
import { useEffect, useRef } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("react", async (importOriginal) => {
  const react = await importOriginal<typeof import("react")>();
  return { ...react, useEffect: vi.fn(react.useEffect), useRef: vi.fn(react.useRef) };
});
vi.mock("maplibre-gl", () => ({ setWorkerUrl: vi.fn(), AttributionControl: vi.fn(), LngLatBounds: vi.fn(), Map: vi.fn(), Marker: vi.fn(), Popup: vi.fn() }));
import { ExpandedPropertyView, LandlordPropertyMap, type LandlordPropertyMapItem } from "./LandlordPropertyMap";

const base = { price: 5000, property_type: "boarding_house", address: "1 St", city: "Cebu", latitude: 10.3, longitude: 123.9, is_available: true };
const properties: LandlordPropertyMapItem[] = [
  { ...base, id: "pending", title: "Pending room", status: "pending", editHref: "/list-property?draftId=d1&revision=2" },
  { ...base, id: "rejected", title: "Rejected house", status: "rejected", editHref: "/list-property?draftId=d2&revision=4" },
  { ...base, id: "approved", title: "Approved flat", status: "approved", editHref: null },
  { ...base, id: "published", title: "Old listing", status: "published", is_available: false },
];
const source = readFileSync("src/features/landlord/LandlordPropertyMap.tsx", "utf8");
const css = readFileSync("src/features/landlord/LandlordPropertyMap.module.css", "utf8");
const pressed = (html: string) => [...html.matchAll(/aria-pressed="true"[^>]*>.*?class="[^"]*">([^<]+)</g)].map(match => match[1]);

describe("LandlordPropertyMap", () => {
  it("labels submitted property review states", () => {
    const html = renderToStaticMarkup(<LandlordPropertyMap properties={properties} />);
    expect(html).toContain("Pending review");
    expect(html).toContain("Changes requested");
    expect(html).toContain("Published · Available");
    expect(html).toContain("Published · Unavailable");
    expect(html).not.toContain("Live · Available");
    expect(html).toContain('data-status="pending"');
  });
  it("renders Edit submission links beside, not inside, the card buttons", () => {
    const html = renderToStaticMarkup(<LandlordPropertyMap properties={properties} />);
    expect(html).toContain('href="/list-property?draftId=d1&amp;revision=2"');
    expect(html).toContain('href="/list-property?draftId=d2&amp;revision=4"');
    expect(html.match(/Edit submission/g)).toHaveLength(2);
    for (const button of html.match(/<button[^>]*aria-pressed[\s\S]*?<\/button>/g) ?? []) expect(button).not.toContain("<a");
  });
  it("selects initialSelectedId when it matches and falls back to the first property", () => {
    expect(pressed(renderToStaticMarkup(<LandlordPropertyMap properties={properties} initialSelectedId="rejected" />))).toEqual(["Rejected house"]);
    expect(pressed(renderToStaticMarkup(<LandlordPropertyMap properties={properties} initialSelectedId="missing" />))).toEqual(["Pending room"]);
    expect(pressed(renderToStaticMarkup(<LandlordPropertyMap properties={properties} />))).toEqual(["Pending room"]);
  });
  it("centers on the selected property and adds edit links to popups", () => {
    expect(source).toContain("markerRefs.current[selectedIndex]?.togglePopup()");
    expect(source).toContain('edit.textContent = "Edit submission"');
  });
  it("shows cover photos and an Expand button outside the card button", () => {
    const withPhotos = [{ ...properties[0], imageUrls: ["https://cdn.test/a.jpg", "https://cdn.test/b.jpg"] }, properties[1]];
    const html = renderToStaticMarkup(<LandlordPropertyMap properties={withPhotos} />);
    expect(html.match(/<img(?=[^>]*src="https:\/\/cdn\.test\/a\.jpg")(?=[^>]*alt="Photo of Pending room")[^>]*>/g)).toHaveLength(1);
    expect(html).not.toContain("b.jpg");
    expect(html.match(/aria-label="Expand [^"]+"/g)).toEqual(['aria-label="Expand Pending room"', 'aria-label="Expand Rejected house"']);
    for (const button of html.match(/<button[^>]*aria-pressed[\s\S]*?<\/button>/g) ?? []) expect(button).not.toContain("Expand");
    expect(source).toContain("styles.popupExpandButton");
    expect(source).toContain('"Expand " + property.title');
  });
  it("renders the expanded multi-photo viewer and details", () => {
    const property = { ...properties[0], imageUrls: ["https://cdn.test/a.jpg", "https://cdn.test/b.jpg"], description: "Near IT Park", amenities: ["wifi", "parking"] };
    const html = renderToStaticMarkup(<ExpandedPropertyView property={property} photoIndex={1} onPhotoIndexChange={() => undefined} />);
    expect(html).toContain('src="https://cdn.test/b.jpg"');
    expect(html).toContain("2 / 2");
    expect(html).toContain('aria-label="Previous photo"');
    expect(html).toContain('aria-label="Next photo"');
    expect(html).toContain("Pending review");
    expect(html).toContain("Near IT Park");
    expect(html).toContain("<li>parking</li>");
    expect(html).toContain("Edit submission");
  });
  it("shows a placeholder and no photo controls without photos", () => {
    const html = renderToStaticMarkup(<ExpandedPropertyView property={properties[2]} photoIndex={0} onPhotoIndexChange={() => undefined} />);
    expect(html).toContain("No photos uploaded");
    expect(html).not.toContain("Next photo");
    expect(html).not.toContain("Edit submission");
  });
  it("keeps popup actions reachable: status row and divider sit above the actions, and the mobile sheet collapses on open", () => {
    expect(source).toContain("styles.popupStatusRow");
    expect(source).toContain("content.append(closeBtn, topRow, statusRow, divider, actions)");
    expect(source).toContain('popup.on("open"');
    expect(source).toContain("setPanelCollapsed(true)");
    expect(source).toContain("popupViewPadding()");
  });
  it("renders panel collapse and fit all properties controls", () => {
    const html = renderToStaticMarkup(<LandlordPropertyMap properties={properties} />);
    expect(html).toContain('aria-label="Collapse properties panel"');
    expect(html).toContain('title="Fit all properties"');
    expect(source).toContain('"View property details ↗"');
    expect(source).toContain("setPanelCollapsed");
    expect(source).toContain("fitAllProperties");
  });
  it("prevents horizontal overflow and button truncation in the left property panel", () => {
    expect(css).toMatch(/\.propertyList\s*\{[^}]*overflow-x:\s*hidden;/);
    expect(css).toMatch(/\.propertyItem\s*\{[^}]*grid-template-columns:\s*minmax\(0,\s*1fr\);/);
    expect(css).toMatch(/\.propertyItem\s*\{[^}]*min-width:\s*0;/);
    expect(css).toMatch(/\.propertyCard\s*\{[^}]*min-width:\s*0;/);
    expect(css).toMatch(/\.propertyCardContent\s*\{[^}]*min-width:\s*0;/);
    expect(css).toMatch(/\.propertyActions\s*\{[^}]*grid-template-columns:\s*minmax\(0,\s*1fr\)\s+minmax\(0,\s*1fr\);/);
    expect(css).toMatch(/\.cardPrimaryAction\s*\{[^}]*min-width:\s*0;/);
    expect(css).toMatch(/\.cardPrimaryAction\s*\{[^}]*padding:\s*0\s+0\.55rem;/);
    expect(css).toMatch(/\.propertyItem\s+\.secondaryLink\s*\{[^}]*min-width:\s*0;/);
    expect(css).toMatch(/\.propertyItem\s+\.secondaryLink\s*\{[^}]*padding:\s*0\s+0\.55rem;/);
  });
  it("aligns pending (amber) and rejected (rose) status pills and map markers with landlord dashboard", () => {
    expect(css).toMatch(/\.underReview\s*\{[^}]*background:\s*#fffbeb;/);
    expect(css).toMatch(/\.underReview\s*\{[^}]*border-color:\s*#fde68a;/);
    expect(css).toMatch(/\.underReview\s*\{[^}]*color:\s*#(?:b45309|92400e);/);
    expect(css).toMatch(/:global\(\.dark\)\s+\.underReview\s*\{[^}]*color:\s*#fbbf24;/);
    expect(css).toMatch(/\.actionNeeded\s*\{[^}]*background:\s*#fff1f2;/);
    expect(css).toMatch(/\.actionNeeded\s*\{[^}]*border-color:\s*#fecdd3;/);
    expect(css).toMatch(/\.actionNeeded\s*\{[^}]*color:\s*#be123c;/);
    expect(css).toMatch(/:global\(\.dark\)\s+\.actionNeeded\s*\{[^}]*color:\s*#fb7185;/);
    expect(css).toMatch(/\.marker\[data-status="pending"\]\s*\{\s*background:\s*#(?:d97706|f59e0b);/);
    expect(css).toMatch(/\.marker\[data-status="rejected"\]\s*\{\s*background:\s*#(?:e11d48|f43f5e);/);
    expect(css).not.toContain(".pinDot");
  });
});

describe("LandlordPropertyMap startup location", () => {
  afterEach(() => {
    vi.resetAllMocks();
    vi.unstubAllGlobals();
  });

  function loadMap({
    getCurrentPosition,
    listings = properties,
    initialSelectedId,
  }: {
    getCurrentPosition?: Geolocation["getCurrentPosition"];
    listings?: LandlordPropertyMapItem[];
    initialSelectedId?: string;
  } = {}) {
    const element = () => ({
      dataset: {},
      addEventListener: vi.fn(),
      append: vi.fn(),
      setAttribute: vi.fn(),
      querySelector: vi.fn(() => null),
    });
    vi.stubGlobal("document", { createElement: element, documentElement: { classList: { contains: () => false } } });
    vi.stubGlobal("window", { matchMedia: () => ({ matches: false }) });
    vi.stubGlobal("navigator", { geolocation: getCurrentPosition && { getCurrentPosition } });
    vi.stubGlobal("MutationObserver", class {
      observe() {}
      disconnect() {}
    });

    const map = {
      addControl: vi.fn(),
      on: vi.fn(),
      off: vi.fn(),
      once: vi.fn<(event: string, listener: () => void) => void>(),
      easeTo: vi.fn(),
      fitBounds: vi.fn(),
      flyTo: vi.fn(),
      remove: vi.fn(),
    };
    const setLngLat = vi.fn().mockReturnThis();
    const addTo = vi.fn().mockReturnThis();
    vi.mocked(MapLibreMap).mockImplementation(function (this: MapLibreMap) {
      Object.assign(this, map);
    });
    vi.mocked(Marker).mockImplementation(function (this: Marker) {
      Object.assign(this, { setLngLat, addTo, setPopup: vi.fn().mockReturnThis(), remove: vi.fn(), togglePopup: vi.fn() });
    });
    vi.mocked(Popup).mockImplementation(function (this: Popup) {
      Object.assign(this, { setDOMContent: vi.fn(), on: vi.fn() });
    });
    vi.mocked(LngLatBounds).mockImplementation(function (this: LngLatBounds) {
      Object.assign(this, { extend: vi.fn(), isEmpty: () => listings.length === 0 });
    });
    vi.mocked(useRef)
      .mockReturnValueOnce({ current: null })
      .mockReturnValueOnce({ current: null })
      .mockReturnValueOnce({ current: element() });

    vi.mocked(useEffect).mockClear();
    renderToStaticMarkup(<LandlordPropertyMap properties={listings} initialSelectedId={initialSelectedId} />);
    const cleanup = vi.mocked(useEffect).mock.calls[1][0]();
    const onLoad = map.once.mock.calls.find(([event]) => event === "load")?.[1];
    expect(onLoad).toBeTypeOf("function");
    return { map, onLoad: onLoad!, cleanup, setLngLat, addTo };
  }

  it("requests fresh GPS on load, places a blue marker, and flies to the user", () => {
    const getCurrentPosition = vi.fn<Geolocation["getCurrentPosition"]>();
    const { map, onLoad, setLngLat, addTo } = loadMap({ getCurrentPosition });
    expect(getCurrentPosition).not.toHaveBeenCalled();
    onLoad();
    expect(getCurrentPosition).toHaveBeenCalledWith(expect.any(Function), expect.any(Function), {
      enableHighAccuracy: true, timeout: 8000, maximumAge: 0,
    });
    const [success] = getCurrentPosition.mock.calls[0];
    success({ coords: { longitude: 123.95, latitude: 10.32 } } as GeolocationPosition);
    expect(Marker).toHaveBeenLastCalledWith({ color: "#2563eb" });
    expect(setLngLat).toHaveBeenLastCalledWith([123.95, 10.32]);
    expect(addTo).toHaveBeenLastCalledWith(vi.mocked(MapLibreMap).mock.instances[0]);
    expect(map.flyTo).toHaveBeenCalledWith({ center: [123.95, 10.32], zoom: 15.5, duration: 500 });
    expect(map.fitBounds).not.toHaveBeenCalled();
  });

  it("fits property bounds when GPS is denied", () => {
    const getCurrentPosition = vi.fn<Geolocation["getCurrentPosition"]>();
    const { map, onLoad } = loadMap({ getCurrentPosition });
    onLoad();
    expect(map.fitBounds).not.toHaveBeenCalled();
    getCurrentPosition.mock.calls[0][1]?.({ code: 1 } as GeolocationPositionError);
    expect(map.fitBounds).toHaveBeenCalledWith(vi.mocked(LngLatBounds).mock.instances[0], expect.objectContaining({ duration: 0 }));
    expect(map.flyTo).not.toHaveBeenCalled();
  });

  it("fits property bounds immediately when GPS is unavailable", () => {
    const { map, onLoad } = loadMap();
    onLoad();
    expect(map.fitBounds).toHaveBeenCalledOnce();
    expect(map.flyTo).not.toHaveBeenCalled();
  });

  it("keeps the Metro Cebu startup center without properties or GPS", () => {
    const { map, onLoad } = loadMap({ listings: [] });
    onLoad();
    expect(MapLibreMap).toHaveBeenCalledWith(expect.objectContaining({ center: [123.8854, 10.3157] }));
    expect(map.fitBounds).not.toHaveBeenCalled();
    expect(map.flyTo).not.toHaveBeenCalled();
    expect(map.easeTo).not.toHaveBeenCalled();
  });

  it("honors an initial property selection without requesting GPS", () => {
    const getCurrentPosition = vi.fn<Geolocation["getCurrentPosition"]>();
    const { map, onLoad } = loadMap({ getCurrentPosition, initialSelectedId: properties[0].id });
    onLoad();
    expect(getCurrentPosition).not.toHaveBeenCalled();
    expect(map.easeTo).toHaveBeenCalledWith(expect.objectContaining({ center: [123.9, 10.3], duration: 0 }));
  });

  it("ignores a GPS result after map cleanup", () => {
    const getCurrentPosition = vi.fn<Geolocation["getCurrentPosition"]>();
    const { map, onLoad, cleanup } = loadMap({ getCurrentPosition, listings: [] });
    onLoad();
    cleanup?.();
    getCurrentPosition.mock.calls[0][0]({ coords: { longitude: 123.95, latitude: 10.32 } } as GeolocationPosition);
    expect(Marker).not.toHaveBeenCalled();
    expect(map.flyTo).not.toHaveBeenCalled();
  });
});
