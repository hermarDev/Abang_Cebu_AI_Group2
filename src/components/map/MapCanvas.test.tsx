import { readFileSync } from "node:fs";
import { Children, isValidElement, type ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MapCanvas } from "./MapCanvas";
import { METRO_CEBU_CENTER } from "./map-geometry";

const source = readFileSync("src/components/map/MapCanvas.tsx", "utf8");
const styles = readFileSync("src/components/map/MapCanvas.module.css", "utf8");

describe("MapCanvas controls", () => {
  it("keeps provider attribution toggleable on every screen size", () => {
    expect(source).toContain("if (showAttribution)");
    expect(source).toContain("new AttributionControl({");
    expect(source).toContain("compact: true");
    expect(source).toContain('}), "bottom-left"');
    expect(source).toContain('https://openfreemap.org');
    expect(source).toContain('https://www.openmaptiles.org/');
    expect(source).toContain('https://www.openstreetmap.org/copyright');
    expect(source).toContain('process.env.NEXT_PUBLIC_MAP_STYLE_URL !== "/styles/osm.json"');
  });
  it("positions map credits away from desktop chat and above the mobile results sheet", () => {
    expect(styles).toContain(".mapRoot :global(.maplibregl-ctrl-bottom-left)");
    expect(styles).toContain("left: auto");
    expect(styles).toContain("justify-content: flex-end");
    expect(styles).toContain("bottom: calc(min(calc(var(--results-sheet-height, 42dvh) + 1rem), calc(100dvh - 10rem)) + 10.375rem)");
    expect(styles).not.toContain("bottom: calc(max(42dvh, 18rem) + 5.5rem)");
    expect(styles).toContain("margin: 0 0 0.625rem");
    expect(styles).toContain("+ 0.625rem)");
  });

  it("anchors mobile map controls above the active results-sheet position", () => {
    const controlsRule = [...styles.matchAll(/\.controlledControls\s*\{([^}]*)\}/g)].at(-1)?.[1] ?? "";

    expect(controlsRule).toContain("bottom: min(calc(var(--results-sheet-height, 42dvh) + 1rem), calc(100dvh - 10rem))");
    expect(styles).not.toContain("bottom: calc(max(42dvh, 18rem) + 5.5rem)");
  });

  it("keeps zoom and locate actions in one compact toolbar and removes the Metro Cebu reset button", () => {
    const controls = source.split('aria-label="Map controls"')[1]?.split("</section>")[0];

    expect(controls).toBeDefined();
    expect(controls).toContain('aria-label="Zoom in"');
    expect(controls).toContain('aria-label="Zoom out"');
    expect(controls).toContain('aria-label={');
    expect(controls).toContain('"Locate me"');
    expect(controls).not.toContain("Metro Cebu");
    expect(controls).toContain('onClick={locateMe}');
    expect(controls).toContain(".zoomControls");
    expect(styles).toContain(".mapControls");
    expect(styles).toContain(".zoomControls");
  });

  it("resizes the map on observed container changes and cancels pending work on cleanup", () => {
    expect(source).toContain("new ResizeObserver");
    expect(source).toContain("requestAnimationFrame");
    expect(source).toContain("cancelAnimationFrame(rafId)");
    expect(source).toContain("resizeObserver?.disconnect()");
    expect(source).toContain("map.resize()");
  });

  it("uses a keyboard-accessible chooser instead of a native prompt for overlapping markers", () => {
    expect(source).not.toContain("window.prompt");
    expect(source).toContain("RadixPopover.Content");
    expect(source).toContain("Choose a rental");
    expect(source).toContain("rental.verificationStatus");
  });

  it("offers explicit Search this area after map movement", () => {
    expect(source).toContain('className={styles.searchAreaButton}');
    expect(source).toContain("Search this area");
    expect(source).toContain("publishSearchCenter([center.lng, center.lat])");
  });

  it("renders a structured React portal popup with gallery fallback, View details, and Save/Saved actions", () => {
    expect(source).toContain("createPortal");
    expect(source).toContain("No photo available");
    expect(source).toContain("photoCount > 1 &&");
    expect(source).toContain('aria-label="Previous photo"');
    expect(source).toContain('aria-label="Next photo"');
    expect(source).toContain("<span>View details</span>");
    expect(source).toContain('<span>{isSaved ? "Saved" : "Save"}</span>');
    expect(source).toContain("closeButton: false");
    expect(styles).toContain(".rentalPopupMetaRow");
    expect(styles).toContain(".rentalPopupCategory");
    expect(styles).toContain(".rentalPopupPhotoCount");
    expect(styles).toContain(".rentalPopupTitle");
    expect(styles).toContain(".rentalPopupLocation");
    expect(styles).toContain(".rentalPopupPriceRow");
  });

  it("adds a role-gated Message landlord popup action that closes the popup before navigating to messages page", () => {
    expect(source).toContain("{canMessageLandlord && (");
    expect(source).toContain("<span>Message landlord</span>");
    expect(source).toContain("closeRentalPopup(); onMessageLandlord?.(activePopupRental.id);");
    expect(source).toContain("aria-label={`Message landlord about ${activePopupRental.title}`}");
  });

  it("keeps property location picker mode free of rental search overlays even when location is locked", () => {
    expect(source).toContain("const isLocationPicker = Boolean(locationPicker || enablePinDrop || pinCoordinates !== undefined || onPinChange !== undefined);");
    expect(source).toContain("const externallyControlled = externalFilters !== undefined || isLocationPicker;");
    expect(source).toContain("!isLocationPicker && popupPortalTarget");
    expect(source).toContain('!isLocationPicker && mapStatus !== "unavailable" && (assistantControlsTarget');
    expect(source).toContain("setDraggable(Boolean(enablePinDrop))");
  });

  it("hides map controls when unavailable and provides a working Retry map action", () => {
    expect(source).toContain("const [mapRetryKey, setMapRetryKey] = useState(0);");
    expect(source).toContain("}, [decorative, showAttribution, mapRetryKey, applyLocation]);");
    expect(source).toContain('mapStatus !== "unavailable" && (assistantControlsTarget ? createPortal(mapControls, assistantControlsTarget) : mapControls)');
    expect(source).toContain("Interactive map unavailable");
    expect(source).toContain("Retry map");
    expect(source).toContain("setMapRetryKey((current) => current + 1)");
  });
});

const map = vi.hoisted(() => ({
  events: new Map<string, () => void>(),
  flyTo: vi.fn(),
  marker: vi.fn(),
  setLngLat: vi.fn(),
}));

const effects = vi.hoisted(() => [] as (() => void | (() => void))[]);

vi.mock("react", async (importOriginal) => ({
  ...await importOriginal<typeof import("react")>(),
  useEffect: (effect: () => void | (() => void)) => effects.push(effect),
  useRef: (current: unknown) => ({ current }),
  useState: (initial: unknown) => [initial, vi.fn()],
  useMemo: (calculate: () => unknown) => calculate(),
  useCallback: (callback: unknown) => callback,
}));

vi.mock("maplibre-gl", () => ({
  setWorkerUrl: vi.fn(),
  Map: class {
    getCenter() { return { lng: METRO_CEBU_CENTER[0], lat: METRO_CEBU_CENTER[1] }; }
    on(event: string, callback: () => void) { map.events.set(event, callback); }
    once(event: string, callback: () => void) { this.on(event, callback); }
    off(event: string) { map.events.delete(event); }
    flyTo = map.flyTo;
    remove() { map.events.clear(); }
  },
  Marker: class {
    constructor(options: unknown) { map.marker(options); }
    setLngLat(center: unknown) { map.setLngLat(center); return this; }
    addTo() { return this; }
    remove() {}
  },
}));

const gpsCenter = [123.91, 10.32];
const gpsPosition = { coords: { longitude: gpsCenter[0], latitude: gpsCenter[1] } } as GeolocationPosition;
const locationOptions = { enableHighAccuracy: true, timeout: 8000, maximumAge: 0 };

function mountMap(getCurrentPosition?: Geolocation["getCurrentPosition"]) {
  vi.stubGlobal("navigator", getCurrentPosition ? { geolocation: { getCurrentPosition } } : {});
  vi.stubGlobal("cancelAnimationFrame", vi.fn());
  const onSearchCenterChange = vi.fn();
  const tree = MapCanvas({ showAttribution: false, onSearchCenterChange });
  const [canvas] = Children.toArray(tree.props.children as ReactNode[]);
  if (!isValidElement<{ ref: { current: unknown } }>(canvas)) throw new Error("Map canvas missing");
  canvas.props.ref.current = {};
  const cleanups = effects.splice(0).map((effect) => effect());
  const load = map.events.get("load");
  if (!load) throw new Error("Map load handler missing");
  load();
  return {
    tree,
    onSearchCenterChange,
    unmount: () => cleanups.reverse().forEach((cleanup) => cleanup?.()),
  };
}

function findLocateButton(node: ReactNode): (() => void) | undefined {
  if (!isValidElement<{ "aria-label"?: string; children?: ReactNode; onClick?: () => void }>(node)) return;
  if (node.props["aria-label"] === "Locate me") return node.props.onClick;
  for (const child of Children.toArray(node.props.children)) {
    const click = findLocateButton(child);
    if (click) return click;
  }
}

describe("MapCanvas geolocation", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.clearAllMocks();
    map.events.clear();
    effects.length = 0;
  });

  it("centers on GPS and publishes the search center when the map loads", () => {
    const getCurrentPosition = vi.fn((success: PositionCallback) => success(gpsPosition));
    const { onSearchCenterChange } = mountMap(getCurrentPosition);

    expect(getCurrentPosition).toHaveBeenCalledExactlyOnceWith(expect.any(Function), expect.any(Function), locationOptions);
    expect(map.marker).toHaveBeenCalledWith({ color: "#2563eb" });
    expect(map.setLngLat).toHaveBeenCalledWith(gpsCenter);
    expect(map.flyTo).toHaveBeenCalledWith({ center: gpsCenter, zoom: 15.5, duration: 500 });
    expect(onSearchCenterChange).toHaveBeenLastCalledWith(gpsCenter);
  });

  it("flies to GPS coordinates when Locate me is clicked and ignores the older auto lookup", () => {
    const getCurrentPosition = vi.fn<Geolocation["getCurrentPosition"]>();
    const { tree, onSearchCenterChange } = mountMap(getCurrentPosition);
    const click = findLocateButton(tree);
    if (!click) throw new Error("Locate me button missing");
    click();
    expect(getCurrentPosition).toHaveBeenCalledTimes(2);
    getCurrentPosition.mock.calls[1][0](gpsPosition);
    getCurrentPosition.mock.calls[0][0](gpsPosition);

    expect(map.flyTo).toHaveBeenCalledExactlyOnceWith({ center: gpsCenter, zoom: 15.5, duration: 500 });
    expect(onSearchCenterChange).toHaveBeenLastCalledWith(gpsCenter);
  });

  it.each([1, 2, 3, undefined])("keeps Metro Cebu when GPS fails with code %s or is unsupported", (code) => {
    const { onSearchCenterChange } = mountMap(code === undefined ? undefined : (_success, error) => {
      error?.({ code } as GeolocationPositionError);
    });

    expect(onSearchCenterChange).toHaveBeenCalledExactlyOnceWith(METRO_CEBU_CENTER);
    expect(map.flyTo).not.toHaveBeenCalled();
    expect(map.marker).not.toHaveBeenCalled();
  });

  it.each(["camera movement", "unmount"])("ignores pending GPS after %s", (action) => {
    const getCurrentPosition = vi.fn<Geolocation["getCurrentPosition"]>();
    const { onSearchCenterChange, unmount } = mountMap(getCurrentPosition);
    if (action === "unmount") unmount();
    else map.events.get("movestart")?.();
    getCurrentPosition.mock.calls[0][0](gpsPosition);

    expect(onSearchCenterChange).toHaveBeenCalledExactlyOnceWith(METRO_CEBU_CENTER);
    expect(map.flyTo).not.toHaveBeenCalled();
  });
});
