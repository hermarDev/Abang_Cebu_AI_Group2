"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { AttributionControl, LngLatBounds, Map as MapLibreMap, Marker, Popup, setWorkerUrl } from "maplibre-gl";
import { METRO_CEBU_CENTER } from "@/components/map/map-geometry";
import { loadPendingVerificationMap, mapCoordinates } from "./verification-map-data";
import type { VerificationQueueItem } from "./VerificationQueue";
import styles from "./VerificationPropertyMap.module.css";

setWorkerUrl("/maplibre-gl/maplibre-gl-worker.mjs");

const queueHref = (id: string) => `/verification/queue?status=pending_verification&propertyId=${encodeURIComponent(id)}`;
const address = (item: VerificationQueueItem) => [item.streetAddress, item.barangay, item.city].filter(Boolean).join(", ");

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

const coordKey = (coords: [number, number]) => `${coords[0].toFixed(5)},${coords[1].toFixed(5)}`;

function markerClassName(selected: boolean): string {
  return [
    "relative flex size-9 cursor-pointer items-center justify-center rounded-full border-2 border-white text-xs font-bold shadow-md transition-transform focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
    selected ? "scale-110 bg-action text-action-foreground ring-4 ring-action/35" : "bg-amber-500 text-slate-950 hover:scale-105",
  ].join(" ");
}

function buildMarkerElement(item: VerificationQueueItem, selected: boolean, coLocatedCount: number): HTMLButtonElement {
  const el = document.createElement("button");
  el.type = "button";
  el.setAttribute("aria-label", `Select ${item.title || "property"}`);
  el.setAttribute("aria-pressed", selected ? "true" : "false");
  el.className = markerClassName(selected);
  el.innerHTML = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.25" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8"/><path d="M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>`;
  if (coLocatedCount > 1) {
    const badge = document.createElement("span");
    badge.className = "absolute -top-1.5 -right-1.5 flex min-w-5 h-5 items-center justify-center rounded-full border border-white bg-slate-900 px-1 text-[10px] font-bold text-white";
    badge.textContent = String(coLocatedCount);
    el.appendChild(badge);
  }
  return el;
}

export function VerificationMapCard({
  item,
  coLocatedCount = 1,
  onClose,
}: {
  item: VerificationQueueItem;
  coLocatedCount?: number;
  onClose?: () => void;
}) {
  const coords = mapCoordinates(item);
  return (
    <div className="grid gap-2 text-card-foreground">
      <div className="flex items-start justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="rounded-md bg-action/15 px-2 py-0.5 text-xs font-semibold text-action">
            {formatPropertyType(item.propertyType)}
          </span>
          <span className="rounded-md bg-amber-500/15 px-2 py-0.5 text-xs font-medium text-amber-600 dark:text-amber-400">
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
            ×
          </button>
        )}
      </div>
      <h3 className="m-0 text-sm font-semibold leading-snug">{item.title || "Untitled property"}</h3>
      <p className="m-0 text-xs text-muted-foreground">{address(item) || "Address unavailable"}</p>
      {item.landlordName && (
        <p className="m-0 text-xs text-muted-foreground">Landlord: {item.landlordName}</p>
      )}
      {coLocatedCount > 1 && (
        <p className="m-0 text-xs text-muted-foreground">
          {coLocatedCount} pending properties share this pin. Use the list to switch.
        </p>
      )}
      <div className="flex flex-wrap items-center gap-3 pt-1">
        <Link
          href={queueHref(item.id)}
          className="inline-flex min-h-9 items-center rounded-lg bg-action px-3 text-xs font-semibold text-action-foreground hover:opacity-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          Open verification
        </Link>
        {coords && (
          <a
            href={`https://www.openstreetmap.org/directions?to=${coords[1]}%2C${coords[0]}`}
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

export function VerificationMapList({ items, selectedId, onSelect }: { items: VerificationQueueItem[]; selectedId: string | null; onSelect: (id: string) => void }) {
  return (
    <ul className="m-0 grid list-none gap-2 p-0">
      {items.map((item) => {
        const coords = mapCoordinates(item);
        const selected = item.id === selectedId;
        return (
          <li key={item.id} className={`rounded-xl border p-3 transition-colors ${selected ? "border-action bg-action/5" : "border-border bg-card"}`}>
            <button type="button" aria-pressed={selected} onClick={() => onSelect(item.id)} className={`min-h-11 w-full rounded-lg px-2 py-1.5 text-left font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring ${selected ? "bg-action/10 text-action" : ""}`}>
              <span className="mb-1 block text-xs font-medium text-muted-foreground">{formatPropertyType(item.propertyType)}</span>
              {item.title || "Untitled property"}
            </button>
            <p className="m-0 px-2 text-sm text-muted-foreground">{address(item) || "Address unavailable"}</p>
            <p className="m-0 px-2 text-xs text-muted-foreground">{coords ? `${coords[1].toFixed(5)}, ${coords[0].toFixed(5)}` : "Location unavailable"}</p>
            <Link href={queueHref(item.id)} className="mt-2 inline-flex min-h-11 items-center rounded-lg px-2 text-sm font-semibold text-action focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
              Open verification
            </Link>
            {coords && selected && (
              <a href={`https://www.openstreetmap.org/directions?to=${coords[1]}%2C${coords[0]}`} target="_blank" rel="noopener noreferrer" className="ml-2 inline-flex min-h-11 items-center rounded-lg px-2 text-sm text-muted-foreground underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
                Directions (shares this location with OpenStreetMap)
              </a>
            )}
          </li>
        );
      })}
    </ul>
  );
}

export function VerificationPropertyMap({ userId }: { userId: string }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const markersRef = useRef<Map<string, { marker: Marker; el: HTMLButtonElement; coords: [number, number] }>>(new Map());
  const popupRef = useRef<Popup | null>(null);
  const [items, setItems] = useState<VerificationQueueItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tileError, setTileError] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [popupTarget, setPopupTarget] = useState<HTMLDivElement | null>(null);
  const [reload, setReload] = useState(0);

  const coLocatedCounts = useMemo(() => {
    const counts = new Map<string, number>();
    if (!items) return counts;
    for (const item of items) {
      const coords = mapCoordinates(item);
      if (!coords) continue;
      const key = coordKey(coords);
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    return counts;
  }, [items]);

  const selectedItem = useMemo(
    () => items?.find((item) => item.id === selectedId) ?? null,
    [items, selectedId],
  );
  const selectedCoords = selectedItem ? mapCoordinates(selectedItem) : null;
  const selectedCoLocatedCount = selectedCoords ? (coLocatedCounts.get(coordKey(selectedCoords)) ?? 1) : 1;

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

    for (const item of items) {
      const coords = mapCoordinates(item);
      if (!coords) continue;
      const count = coLocatedCounts.get(coordKey(coords)) ?? 1;
      const el = buildMarkerElement(item, false, count);
      el.addEventListener("click", (e) => {
        e.stopPropagation();
        setSelectedId(item.id);
      });
      const marker = new Marker({ element: el }).setLngLat(coords).addTo(mapInstance);
      markers.set(item.id, { marker, el, coords });
      bounds.extend(coords);
    }
    if (!bounds.isEmpty()) mapInstance.fitBounds(bounds, { padding: 60, maxZoom: 15, duration: 0 });

    return () => {
      popupRef.current?.remove();
      popupRef.current = null;
      setPopupTarget(null);
      markers.forEach(({ marker }) => marker.remove());
      markers.clear();
      mapInstance.remove();
      mapRef.current = null;
    };
  }, [items, coLocatedCounts]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    for (const [id, entry] of markersRef.current.entries()) {
      const selected = id === selectedId;
      entry.el.setAttribute("aria-pressed", selected ? "true" : "false");
      entry.el.className = markerClassName(selected);
      entry.el.style.zIndex = selected ? "10" : "1";
    }

    popupRef.current?.remove();
    popupRef.current = null;

    if (!selectedItem || !selectedCoords) {
      queueMicrotask(() => setPopupTarget(null));
      return;
    }

    map.flyTo({
      center: selectedCoords,
      zoom: Math.max(map.getZoom(), 15),
      duration: 450,
    });

    const content = document.createElement("div");
    const stopMapEvent = (e: Event) => { e.stopPropagation(); };
    for (const evt of ["click", "dblclick", "wheel", "pointerdown", "touchstart"]) {
      content.addEventListener(evt, stopMapEvent);
    }

    const popup = new Popup({
      offset: 22,
      maxWidth: "none",
      closeButton: false,
      closeOnClick: false,
    })
      .setLngLat(selectedCoords)
      .setDOMContent(content)
      .addTo(map);

    popupRef.current = popup;
    queueMicrotask(() => setPopupTarget(content));
  }, [selectedId, selectedItem, selectedCoords]);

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

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">
      <div className={`${styles.mapRoot} relative min-h-[50dvh] overflow-hidden rounded-2xl border border-border lg:h-[70dvh]`}>
        <div ref={containerRef} className="h-[50dvh] min-h-80 w-full touch-pan-y lg:h-[70dvh]" role="region" aria-label="Pending properties map" />
        {selectedItem && !selectedCoords && (
          <div role="status" className="absolute top-3 left-3 z-10 rounded-xl border border-border bg-card/95 px-3 py-2 text-xs text-card-foreground shadow-md backdrop-blur">
            <strong>{selectedItem.title || "Selected property"}</strong> has no map coordinates. Use &ldquo;Open verification&rdquo; in the list.
          </div>
        )}
        {popupTarget && selectedItem && createPortal(
          <VerificationMapCard
            item={selectedItem}
            coLocatedCount={selectedCoLocatedCount}
            onClose={() => setSelectedId(null)}
          />,
          popupTarget,
        )}
      </div>
      <details open className="min-w-0 lg:max-h-[70dvh] lg:overflow-y-auto">
        <summary className="flex min-h-11 cursor-pointer items-center font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">Pending properties</summary>
        <section aria-label="Pending properties" className="grid content-start gap-3">
          <button type="button" onClick={() => { setItems(null); setError(null); setSelectedId(null); setReload((n) => n + 1); }} className="min-h-11 justify-self-start rounded-lg px-2 font-semibold text-action focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">Refresh properties</button>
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
              <VerificationMapList items={items} selectedId={selectedId} onSelect={setSelectedId} />
            </>
          )}
        </section>
      </details>
    </div>
  );
}
