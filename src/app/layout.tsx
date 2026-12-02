import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import localFont from "next/font/local";
import "maplibre-gl/dist/maplibre-gl.css";
import "./globals.css";
import { LogoutSyncListener } from "@/components/auth/LogoutSyncListener";
import { ThemeSync } from "@/components/theme/ThemeSync";
import { AppToaster } from "@/components/ui/AppToaster";
import StartupReady from "@/components/startup/StartupReady";
import StartupSplash from "@/components/startup/StartupSplash";
import NavigationTiming from "@/components/startup/NavigationTiming";

const manrope = localFont({ src: "../../public/fonts/manrope-latin-wght-normal.woff2", variable: "--font-manrope", weight: "200 800" });

export const metadata: Metadata = {
  title: "AbangCebu — Find a Place in Cebu",
  description: "Geospatial rental and property discovery platform in Cebu",
  icons: {
    icon: [
      { url: "/icon.svg", type: "image/svg+xml" },
      { url: "/favicon.ico", sizes: "any" },
    ],
    apple: [
      { url: "/apple-icon.png", sizes: "180x180", type: "image/png" },
    ],
  },
};

export const viewport: Viewport = {
  colorScheme: "light dark",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#10151c" },
  ],
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  const supabaseOrigin = (() => {
    try { return process.env.NEXT_PUBLIC_SUPABASE_URL ? new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).origin : null; }
    catch { return null; }
  })();

  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <link rel="preload" href="/styles/osm.json" as="fetch" crossOrigin="anonymous" />
        <link rel="preload" href="/maplibre-gl/maplibre-gl-worker.mjs" as="worker" crossOrigin="anonymous" />
        {supabaseOrigin && <link rel="preconnect" href={supabaseOrigin} crossOrigin="anonymous" />}
        <script nonce={nonce} dangerouslySetInnerHTML={{ __html: `(() => {
          let theme;
          try { theme = localStorage.getItem("abangcebu-theme"); } catch {}
          if (theme !== "light" && theme !== "dark") {
            try { theme = matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"; }
            catch { theme = "light"; }
          }
          document.documentElement.classList.add(theme);
          document.documentElement.style.colorScheme = theme;
          document.documentElement.dataset.startup = "pending";
          try {
            const measure = performance.measure.bind(performance);
            performance.measure = function (name, start, end) {
              if (start && typeof start === "object") {
                const s = start.start, e = start.end;
                if ((typeof s === "number" && !(s >= 0 && isFinite(s))) || (typeof e === "number" && !(e >= 0 && isFinite(e)))) return;
              }
              try { return measure(name, start, end); }
              catch (err) { if (!(err instanceof TypeError && /negative time stamp/i.test(err.message))) throw err; }
            };
          } catch {}
        })();` }} />
      </head>
      <body
        className={`${manrope.variable} antialiased`}
      >
        <ThemeSync />
        <LogoutSyncListener />
        <AppToaster />
        <StartupSplash />
        <StartupReady />
        <NavigationTiming />
        {children}
      </body>
    </html>
  );
}
