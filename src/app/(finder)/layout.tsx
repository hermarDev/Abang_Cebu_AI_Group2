import { FinderOverlayHost } from "./FinderOverlayHost";

export default function FinderLayout({
  children,
  overlay,
}: {
  children: React.ReactNode;
  overlay: React.ReactNode;
}) {
  return (
    <>
      <link rel="preload" href="/styles/osm.json" as="fetch" crossOrigin="anonymous" />
      <link rel="preload" href="/maplibre-gl/maplibre-gl-worker.mjs" as="worker" crossOrigin="anonymous" />
      <FinderOverlayHost overlay={overlay}>{children}</FinderOverlayHost>
    </>
  );
}
