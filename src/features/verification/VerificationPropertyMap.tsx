"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AttributionControl, LngLatBounds, Map as MapLibreMap, Marker, Popup, setWorkerUrl } from "maplibre-gl";
import { Building2, LocateFixed, UserRound, X } from "lucide-react";
import { METRO_CEBU_CENTER } from "@/components/map/map-geometry";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/Avatar";
import { Button } from "@/components/ui/Button";
import { isSafeMediaUrl, MediaPreviewModal } from "@/components/ui/MediaPreviewModal";
import { formatPrice } from "@/features/rentals/search";
import { loadPendingVerificationMap, mapCoordinates } from "./verification-map-data";
import { VerificationActionModal, type VerificationQueueItem } from "./VerificationActionModal";
import styles from "./VerificationPropertyMap.module.css";

setWorkerUrl("/maplibre-gl/maplibre-gl-worker.mjs");

const directionsHref = (coords: [number, number]) => `https://www.google.com/maps/dir/?api=1&destination=${coords[1]}%2C${coords[0]}`;
const address = (item: VerificationQueueItem) => [item.streetAddress, item.barangay, item.city].filter(Boolean).join(", ");
const coordinateLabel = (coords: [number, number] | null) =>
  coords ? `${coords[1].toFixed(5)}, ${coords[0].toFixed(5)}` : "Location unavailable";
const focusRing = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";
const propertyTypeBadge = "w-fit rounded-md bg-action/15 px-2 py-0.5 text-xs font-medium text-action";

const PROPERTY_TYPE_LABELS: Record<string, string> = {
  bedspace: "Bedspace",
  boarding_house: "Boarding house",
  private_room: "Private room",
  shared_room: "Shared room",
  studio: "Studio",
  apartment: "Apartment",
  condo: "Condo",
  house: "House",
};

export function formatPropertyType(value: string | null | undefined): string {
  if (!value) return "Property";
  const key = value.trim().toLowerCase();
  return PROPERTY_TYPE_LABELS[key] ?? key.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase());
}

function PropertyThumbnail({ url, className }: { url?: string | null; className: string }) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  return (
    <span className={`grid shrink-0 place-items-center overflow-hidden rounded-lg bg-muted text-muted-foreground ${className}`}>
      {url && isSafeMediaUrl(url) && url !== failedUrl ? (
        // Signed media URLs are loaded directly from storage.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url} alt="" loading="lazy" className="size-full object-cover" onError={() => setFailedUrl(url)} />
      ) : (
        <Building2 className="size-5" aria-hidden="true" />
      )}
    </span>
  );
}

function LandlordAvatar({ item, className }: { item: VerificationQueueItem; className: string }) {
  const initials = item.landlordName?.trim().split(/\s+/).slice(0, 2).map((name) => name[0]).join("");
  const url = item.landlordAvatarUrl;
  return (
    <Avatar key={url} className={className} aria-hidden="true">
      {url && isSafeMediaUrl(url) && <AvatarImage src={url} />}
      <AvatarFallback>{initials || <UserRound className="size-4" />}</AvatarFallback>
    </Avatar>
  );
}

function landlordPhone(item: VerificationQueueItem) {
  const label = item.landlordPhone?.trim();
  const number = label?.replace(/[\s().-]/g, "");
  return label && number && /^\+?\d+$/.test(number) ? { label, href: `tel:${number}` } : null;
}

const coordKey = (coords: [number, number]) => `${coords[0].toFixed(5)},${coords[1].toFixed(5)}`;

function markerButtonClassName(selected: boolean): string {
  return [
    "relative flex size-9 cursor-pointer items-center justify-center rounded-full border-2 border-white text-xs font-bold shadow-md transition-transform focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
    selected ? "scale-110 bg-action text-action-foreground ring-4 ring-action/35" : "bg-amber-500 text-slate-950 hover:scale-105",
  ].join(" ");
}

function buildMarkerElements(groupItems: VerificationQueueItem[], selected: boolean): { wrapper: HTMLDivElement; button: HTMLButtonElement } {
  // Keep wrapper unstyled so MapLibre's .maplibregl-marker positioning & transform never conflict with Tailwind classes.
  const wrapper = document.createElement("div");
  const button = document.createElement("button");
  button.type = "button";
  const label = groupItems.length === 1
    ? `Select ${groupItems[0].title || "property"}`
    : `Select among ${groupItems.length} pending properties at this location`;
  button.setAttribute("aria-label", label);
  button.setAttribute("aria-pressed", selected ? "true" : "false");
  button.className = markerButtonClassName(selected);
  button.innerHTML = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.25" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8"/><path d="M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>`;
  if (groupItems.length > 1) {
    const badge = document.createElement("span");
    badge.className = "pointer-events-none absolute -top-1.5 -right-1.5 flex h-5 min-w-5 items-center justify-center rounded-full border border-white bg-slate-900 px-1 text-[10px] font-bold text-white";
    badge.textContent = String(groupItems.length);
    button.appendChild(badge);
  }
  wrapper.appendChild(button);
  return { wrapper, button };
}

export function VerificationMapCard({
  item,
  coLocatedCount = 1,
  coLocatedIndex = 0,
  onCycleCoLocated,
  onClose,
  onOpenVerification,
}: {
  item: VerificationQueueItem;
  coLocatedCount?: number;
  coLocatedIndex?: number;
  onCycleCoLocated?: (delta: number) => void;
  onClose?: () => void;
  onOpenVerification: (item: VerificationQueueItem) => void;
}) {
  const coords = mapCoordinates(item);
  const phone = landlordPhone(item);
  return (
    <div className="grid gap-2 text-card-foreground">
      <PropertyThumbnail url={item.coverPhotoUrl} className="h-28 w-full" />
      <div className="flex items-start justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className={propertyTypeBadge}>
            {formatPropertyType(item.propertyType)}
          </span>
          <span className="rounded-md bg-amber-500/15 px-2 py-0.5 text-xs font-medium text-amber-800 dark:text-amber-400">
            Pending verification
          </span>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close property card"
            className="flex size-7 shrink-0 items-center justify-center rounded-md text-sm text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        )}
      </div>
      <h3 className="m-0 wrap-anywhere text-sm font-semibold leading-snug">{item.title || "Untitled property"}</h3>
      <p className="m-0 wrap-anywhere text-xs text-muted-foreground">{address(item) || "Address unavailable"}</p>
      {item.monthlyRent != null && (
        <p className="m-0 text-xs font-semibold tabular-nums">{formatPrice(item.monthlyRent)} / mo</p>
      )}
      {(item.landlordName || item.landlordAvatarUrl || phone) && (
        <div className="flex items-center gap-2">
          <LandlordAvatar item={item} className="size-8" />
          <div className="min-w-0 text-xs">
            <p className="m-0 wrap-anywhere font-medium">{item.landlordName || "Landlord"}</p>
            {phone && (
              <a href={phone.href} aria-label={`Call ${phone.label}`} className={`text-action underline underline-offset-2 ${focusRing}`}>
                {phone.label}
              </a>
            )}
          </div>
        </div>
      )}
      {coLocatedCount > 1 && (
        <div className="flex items-center justify-between gap-2 rounded-lg bg-muted/60 px-2 py-1 text-xs text-muted-foreground">
          <span>{coLocatedIndex + 1} of {coLocatedCount} at this pin</span>
          {onCycleCoLocated && (
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => onCycleCoLocated(-1)}
                aria-label="Previous property at this pin"
                className="rounded px-1.5 py-0.5 font-semibold text-foreground hover:bg-muted"
              >
                Prev
              </button>
              <button
                type="button"
                onClick={() => onCycleCoLocated(1)}
                aria-label="Next property at this pin"
                className="rounded px-1.5 py-0.5 font-semibold text-foreground hover:bg-muted"
              >
                Next
              </button>
            </div>
          )}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-3 pt-1">
        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            onOpenVerification(item);
          }}
          className="inline-flex min-h-11 items-center rounded-lg bg-action px-3 text-xs font-semibold text-action-foreground hover:opacity-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          Open verification
        </button>
        {coords && (
          <a
            href={directionsHref(coords)}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-9 items-center text-xs text-muted-foreground underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            Directions
          </a>
        )}
      </div>
    </div>
  );
}

export function VerificationMapList({ items, selectedId, onSelect, onOpenVerification }: { items: VerificationQueueItem[]; selectedId: string | null; onSelect: (id: string) => void; onOpenVerification: (item: VerificationQueueItem) => void }) {
  return (
    <ul className="m-0 grid list-none gap-2 p-0">
      {items.map((item) => {
        const coords = mapCoordinates(item);
        const selected = item.id === selectedId;
        return (
          <li
            key={item.id}
            className={`rounded-xl border p-3 transition-colors ${selected ? "border-action bg-action/5" : "border-border bg-card"}`}
          >
            <button type="button" aria-pressed={selected} onClick={(e) => { e.stopPropagation(); onSelect(item.id); }} className={`flex w-full items-start gap-3 rounded-lg p-2 text-left ${focusRing} ${selected ? "bg-action/10" : "hover:bg-muted/60"}`}>
              <PropertyThumbnail url={item.coverPhotoUrl} className="size-14" />
              <span className="grid min-w-0 gap-0.5">
                <span className="text-xs font-medium text-muted-foreground">{formatPropertyType(item.propertyType)}</span>
                <span className={`wrap-anywhere font-semibold ${selected ? "text-action" : ""}`}>{item.title || "Untitled property"}</span>
                <span className="wrap-anywhere text-xs text-muted-foreground">{address(item) || "Address unavailable"}</span>
                {item.landlordName && <span className="wrap-anywhere text-xs text-muted-foreground">{item.landlordName}</span>}
              </span>
            </button>
            <p className="m-0 px-2 text-xs tabular-nums text-muted-foreground">{coordinateLabel(coords)}</p>
            <button type="button" onClick={(e) => { e.stopPropagation(); onOpenVerification(item); }} className="mt-2 inline-flex min-h-11 items-center rounded-lg px-2 text-sm font-semibold text-action hover:bg-action/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
              Open verification
            </button>
            {coords && selected && (
              <a href={directionsHref(coords)} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()} className="ml-2 inline-flex min-h-11 items-center rounded-lg px-2 text-sm text-muted-foreground underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
                Directions (opens Google Maps)
              </a>
            )}
          </li>
        );
      })}
    </ul>
  );
}

export function SelectedPropertyPreview({
  item,
  onOpenVerification,
}: {
  item: VerificationQueueItem;
  onOpenVerification: (item: VerificationQueueItem) => void;
}) {
  const [activePhoto, setActivePhoto] = useState<{ url: string; title: string } | null>(null);
  const title = item.title || "Untitled property";
  const coords = mapCoordinates(item);
  const phone = landlordPhone(item);
  const photos = item.photoUrls?.filter(isSafeMediaUrl) ?? [];

  return (
    <section aria-label="Selected property preview" className="grid min-w-0 gap-4 rounded-xl border border-border bg-card p-4 text-card-foreground">
      <div className="grid gap-1">
        <span className={propertyTypeBadge}>{formatPropertyType(item.propertyType)}</span>
        <h2 className="m-0 wrap-anywhere text-base font-semibold">{title}</h2>
        {item.monthlyRent != null && (
          <p className="m-0 text-sm font-semibold tabular-nums">{formatPrice(item.monthlyRent)} / mo</p>
        )}
      </div>
      {photos.length > 0 ? (
        <ul aria-label="Property photos" className="-mx-1 -my-1 flex min-w-0 list-none gap-2 overflow-x-auto p-1">
          {photos.map((url, index) => {
            const photoTitle = `${title} — photo ${index + 1}`;
            return (
              <li key={url} className="shrink-0">
                <button type="button" aria-label={`View photo ${index + 1} of ${photos.length}`} aria-haspopup="dialog"
                  onClick={() => setActivePhoto({ url, title: photoTitle })}
                  className={`block rounded-lg ${focusRing}`}>
                  <PropertyThumbnail url={url} className="h-16 w-24" />
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="m-0 rounded-lg bg-muted px-3 py-2 text-sm text-muted-foreground">No photos uploaded</p>
      )}
      <div className="grid gap-1 text-sm">
        {item.description && <p className="m-0 line-clamp-3 wrap-anywhere">{item.description}</p>}
        <p className="m-0 wrap-anywhere text-muted-foreground">{address(item) || "Address unavailable"}</p>
        <p className="m-0 text-xs tabular-nums text-muted-foreground">{coordinateLabel(coords)}</p>
      </div>
      <div className="grid gap-2 border-t border-border pt-4">
        <div className="flex items-center gap-3">
          <LandlordAvatar item={item} className="size-10" />
          <div className="min-w-0">
            <h3 className="m-0 wrap-anywhere text-sm font-semibold">{item.landlordName || "Name unavailable"}</h3>
            <p className="m-0 text-xs text-muted-foreground">Landlord</p>
          </div>
        </div>
        {item.landlordBio && <p className="m-0 line-clamp-3 wrap-anywhere text-sm text-muted-foreground">{item.landlordBio}</p>}
        {phone ? (
          <a href={phone.href} className={`inline-flex min-h-11 w-fit items-center rounded-lg border border-border px-3 text-sm font-semibold text-action hover:bg-muted ${focusRing}`}>
            Call {phone.label}
          </a>
        ) : (
          <p className="m-0 text-sm text-muted-foreground">No phone on file</p>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-border pt-4">
        <Button type="button" onClick={() => onOpenVerification(item)}>Open verification</Button>
        {coords && (
          <a href={directionsHref(coords)} target="_blank" rel="noopener noreferrer"
            className={`inline-flex min-h-11 items-center text-sm text-muted-foreground underline underline-offset-2 ${focusRing}`}>
            Directions (opens Google Maps)
          </a>
        )}
      </div>
      <MediaPreviewModal
        open={activePhoto !== null}
        url={activePhoto?.url ?? null}
        title={activePhoto?.title ?? "Property photo"}
        onClose={() => setActivePhoto(null)}
      />
    </section>
  );
}

type CoordinateGroup = {
  key: string;
  coords: [number, number];
  items: VerificationQueueItem[];
};

export function refreshPendingVerificationMap({
  setItems,
  setError,
  setSelectedId,
  setPopupTarget,
  setReload,
}: {
  setItems: (items: VerificationQueueItem[] | null) => void;
  setError: (error: string | null) => void;
  setSelectedId: (id: string | null) => void;
  setPopupTarget: (target: HTMLDivElement | null) => void;
  setReload: (update: (reload: number) => number) => void;
}) {
  setSelectedId(null);
  setPopupTarget(null);
  setError(null);
  setItems(null);
  setReload((reload) => reload + 1);
}

export function VerificationPropertyMap({ userId }: { userId: string }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const locationMarkerRef = useRef<Marker | null>(null);
  const locationRequestRef = useRef(0);
  const markersRef = useRef<Map<string, { marker: Marker; wrapper: HTMLDivElement; button: HTMLButtonElement; group: CoordinateGroup }>>(new Map());
  const popupRef = useRef<Popup | null>(null);
  const [items, setItems] = useState<VerificationQueueItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tileError, setTileError] = useState(false);
  const [mapReady, setMapReady] = useState(false);
  const [locating, setLocating] = useState(false);
  const [locationMessage, setLocationMessage] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [activeItem, setActiveItem] = useState<VerificationQueueItem | null>(null);
  const [selectNonce, setSelectNonce] = useState(0);
  const [popupTarget, setPopupTarget] = useState<HTMLDivElement | null>(null);
  const [reload, setReload] = useState(0);

  const locateMe = useCallback((map: MapLibreMap) => {
    const requestId = ++locationRequestRef.current;
    const isCurrent = () => locationRequestRef.current === requestId && mapRef.current === map;
    const fallBack = (message: string) => {
      if (!isCurrent()) return;
      locationMarkerRef.current?.remove();
      locationMarkerRef.current = null;
      map.flyTo({ center: METRO_CEBU_CENTER, zoom: 12, duration: 500 });
      setLocating(false);
      setLocationMessage(message);
    };

    const geolocation = navigator.geolocation;
    if (!geolocation) {
      fallBack("Location is unavailable in this browser. Showing Metro Cebu.");
      return;
    }

    setLocating(true);
    setLocationMessage("Finding your location…");
    geolocation.getCurrentPosition(
      ({ coords }) => {
        if (!isCurrent()) return;
        const center: [number, number] = [coords.longitude, coords.latitude];
        if (locationMarkerRef.current) {
          locationMarkerRef.current.setLngLat(center);
        } else {
          locationMarkerRef.current = new Marker({ color: "#2563eb" }).setLngLat(center).addTo(map);
        }
        map.flyTo({ center, zoom: 15.5, duration: 500 });
        setLocating(false);
        setLocationMessage("Showing your location.");
      },
      () => fallBack("Could not get your location. Showing Metro Cebu."),
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 0 },
    );
  }, []);

  const selectProperty = (id: string) => {
    setSelectedId(id);
    setSelectNonce((n) => n + 1);
  };

  const refreshPendingMap = () => refreshPendingVerificationMap({
    setItems,
    setError,
    setSelectedId,
    setPopupTarget,
    setReload,
  });

  const coordinateGroups = useMemo(() => {
    const groups = new Map<string, CoordinateGroup>();
    if (!items) return groups;
    for (const item of items) {
      const coords = mapCoordinates(item);
      if (!coords) continue;
      const key = coordKey(coords);
      const existing = groups.get(key);
      if (existing) {
        existing.items.push(item);
      } else {
        groups.set(key, { key, coords, items: [item] });
      }
    }
    return groups;
  }, [items]);

  const selectedItem = useMemo(
    () => items?.find((item) => item.id === selectedId) ?? null,
    [items, selectedId],
  );
  const selectedCoords = useMemo(
    () => (selectedItem ? mapCoordinates(selectedItem) : null),
    [selectedItem],
  );
  const selectedGroup = selectedCoords ? coordinateGroups.get(coordKey(selectedCoords)) ?? null : null;
  const selectedCoLocatedIndex = selectedGroup && selectedItem
    ? Math.max(0, selectedGroup.items.findIndex((i) => i.id === selectedItem.id))
    : 0;

  useEffect(() => {
    const controller = new AbortController();
    loadPendingVerificationMap(userId, controller.signal)
      .then((loaded) => { setError(null); setItems(loaded); })
      .catch((e: unknown) => { if (!controller.signal.aborted) setError(e instanceof Error ? e.message : "Could not load the map."); });
    return () => controller.abort();
  }, [userId, reload]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || !items) return;
    const dark = document.documentElement.classList.contains("dark");
    let map: MapLibreMap | null = null;
    let failed = false;
    try {
      map = new MapLibreMap({ container, style: dark ? "/styles/osm-dark.json" : "/styles/osm.json", center: METRO_CEBU_CENTER, zoom: 12, attributionControl: false });
      map.addControl(new AttributionControl({ compact: true }), "bottom-left");
      map.on("error", () => setTileError(true));
    } catch {
      failed = true;
    }
    if (failed || !map) {
      queueMicrotask(() => setTileError(true));
      return;
    }
    const mapInstance = map;
    mapRef.current = mapInstance;
    const bounds = new LngLatBounds();
    const markers = markersRef.current;
    markers.clear();

    for (const group of coordinateGroups.values()) {
      const { wrapper, button } = buildMarkerElements(group.items, false);
      button.addEventListener("click", (e) => {
        e.stopPropagation();
        setSelectedId((prev) => {
          const idx = group.items.findIndex((i) => i.id === prev);
          if (idx >= 0 && group.items.length > 1) {
            return group.items[(idx + 1) % group.items.length].id;
          }
          return group.items[0].id;
        });
        setSelectNonce((n) => n + 1);
      });
      const marker = new Marker({ element: wrapper }).setLngLat(group.coords).addTo(mapInstance);
      markers.set(group.key, { marker, wrapper, button, group });
      bounds.extend(group.coords);
    }
    if (!bounds.isEmpty()) mapInstance.fitBounds(bounds, { padding: 60, maxZoom: 15, duration: 0 });
    const onLoad = () => {
      setMapReady(true);
      locateMe(mapInstance);
    };
    mapInstance.once("load", onLoad);

    return () => {
      mapInstance.off("load", onLoad);
      locationRequestRef.current += 1;
      locationMarkerRef.current?.remove();
      locationMarkerRef.current = null;
      setMapReady(false);
      setLocating(false);
      setLocationMessage("");
      popupRef.current?.remove();
      popupRef.current = null;
      setPopupTarget(null);
      markers.forEach(({ marker }) => marker.remove());
      markers.clear();
      mapInstance.remove();
      mapRef.current = null;
    };
  }, [items, coordinateGroups, locateMe]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    let active = true;

    const selectedKey = selectedCoords ? coordKey(selectedCoords) : null;
    for (const [key, entry] of markersRef.current.entries()) {
      const selected = key === selectedKey;
      entry.button.setAttribute("aria-pressed", selected ? "true" : "false");
      entry.button.className = markerButtonClassName(selected);
      entry.wrapper.style.zIndex = selected ? "10" : "1";
    }

    popupRef.current?.remove();
    popupRef.current = null;

    if (!selectedItem || !selectedCoords) {
      queueMicrotask(() => {
        if (active) setPopupTarget(null);
      });
      return () => { active = false; };
    }

    // Place the pin low enough to leave room for its popup above it.
    map.flyTo({
      center: selectedCoords,
      offset: [0, Math.max(0, map.getContainer().clientHeight / 2 - 44)],
      zoom: Math.max(map.getZoom(), 15),
      duration: 450,
    });

    const content = document.createElement("div");
    const stopMapEvent = (e: Event) => { e.stopPropagation(); };
    for (const evt of ["click", "dblclick", "wheel", "pointerdown", "touchstart"]) {
      content.addEventListener(evt, stopMapEvent);
    }

    const popup = new Popup({
      anchor: "bottom",
      offset: 22,
      maxWidth: "none",
      closeButton: false,
      closeOnClick: false,
    })
      .setLngLat(selectedCoords)
      .setDOMContent(content)
      .addTo(map);

    popupRef.current = popup;
    queueMicrotask(() => {
      if (active && popupRef.current === popup) setPopupTarget(content);
    });
    return () => { active = false; };
  }, [selectedId, selectNonce, selectedItem, selectedCoords]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const observer = new MutationObserver(() => {
      const nextDark = document.documentElement.classList.contains("dark");
      map.setStyle(nextDark ? "/styles/osm-dark.json" : "/styles/osm.json");
    });
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    return () => observer.disconnect();
  }, [items]);

  const cycleCoLocated = selectedGroup && selectedGroup.items.length > 1
    ? (delta: number) => {
        const nextIdx = (selectedCoLocatedIndex + delta + selectedGroup.items.length) % selectedGroup.items.length;
        selectProperty(selectedGroup.items[nextIdx].id);
      }
    : undefined;

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">
      <div className={`${styles.mapRoot} relative min-h-[50dvh] overflow-hidden rounded-2xl border border-border lg:h-[70dvh]`}>
        <div ref={containerRef} className="h-[50dvh] min-h-80 w-full touch-pan-y lg:h-[70dvh]" role="region" aria-label="Pending properties map" />
        <div className="absolute top-3 right-3 z-10 flex max-w-[calc(100%-1.5rem)] flex-col items-end gap-2">
          <button type="button" aria-label="Locate me" title="Locate me" disabled={!mapReady || locating}
            onClick={() => { if (mapRef.current) locateMe(mapRef.current); }}
            className={`grid size-11 place-items-center rounded-lg border border-border bg-card text-action shadow-md enabled:hover:bg-muted disabled:opacity-50 ${focusRing}`}>
            <LocateFixed size={20} aria-hidden="true" />
          </button>
          <p role="status" className={locationMessage ? "m-0 rounded-lg border border-border bg-card px-3 py-2 text-xs text-card-foreground shadow-md" : "sr-only"}>
            {locationMessage}
          </p>
        </div>
        {selectedItem && !selectedCoords && (
          <div role="status" className="absolute top-3 left-3 z-10 rounded-xl border border-border bg-card/95 px-3 py-2 text-xs text-card-foreground shadow-md backdrop-blur">
            <strong>{selectedItem.title || "Selected property"}</strong> has no map coordinates.
          </div>
        )}
        {popupTarget && selectedItem && createPortal(
          <VerificationMapCard
            item={selectedItem}
            coLocatedCount={selectedGroup?.items.length ?? 1}
            coLocatedIndex={selectedCoLocatedIndex}
            onCycleCoLocated={cycleCoLocated}
            onClose={() => setSelectedId(null)}
            onOpenVerification={setActiveItem}
          />,
          popupTarget,
        )}
      </div>
      <div className="min-w-0 lg:max-h-[70dvh] lg:overflow-y-auto">
        {selectedItem && (
          <SelectedPropertyPreview key={selectedItem.id} item={selectedItem} onOpenVerification={setActiveItem} />
        )}
        <details open className={selectedItem ? "mt-4" : undefined}>
          <summary className="flex min-h-11 cursor-pointer items-center font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">Pending properties</summary>
          <section aria-label="Pending properties" className="grid content-start gap-3">
            <button type="button" onClick={refreshPendingMap} className="min-h-11 justify-self-start rounded-lg px-2 font-semibold text-action focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">Refresh properties</button>
            {error ? (
              <div role="alert" className="rounded-xl border border-destructive/40 bg-destructive/10 p-3 text-sm">
                {error} Some pending properties may be missing.
                <button type="button" onClick={() => { setItems(null); setReload((n) => n + 1); }} className="ml-2 min-h-11 font-semibold underline">Retry</button>
              </div>
            ) : items === null ? (
              <p role="status" className="m-0 text-sm text-muted-foreground">Loading pending properties…</p>
            ) : items.length === 0 ? (
              <p className="m-0 text-sm text-muted-foreground">No properties are pending verification.</p>
            ) : (
              <>
                <p role="status" className="m-0 text-sm text-muted-foreground">{items.length} pending. List is loaded in pages and may change; refresh to update.</p>
                {tileError && <p role="status" className="m-0 text-sm text-muted-foreground">Map tiles are unavailable. Use the list.</p>}
                <VerificationMapList items={items} selectedId={selectedId} onSelect={selectProperty} onOpenVerification={setActiveItem} />
              </>
            )}
          </section>
        </details>
      </div>
      <VerificationActionModal
        key={activeItem?.id ?? "closed"}
        userId={userId}
        item={activeItem}
        onClose={() => setActiveItem(null)}
        onSuccess={refreshPendingMap}
      />
    </div>
  );
}
