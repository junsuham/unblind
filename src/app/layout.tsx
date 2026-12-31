import type { Metadata, Viewport } from "next";
import { PwaLifecycle } from "@/app/components/PwaLifecycle";
import { AppLaunchSplash } from "@/app/components/AppLaunchSplash";
import { GlobalPraisePlayer } from "@/app/components/GlobalPraisePlayer";
import { ConnectionStatus } from "@/app/components/ConnectionStatus";
import { WebVitalsReporter } from "@/app/components/WebVitalsReporter";
import "./globals.css";

export const metadata: Metadata = {
  applicationName: "언블라인드",
  title: "언블라인드",
  description: "청년의 때 고민과 기도 제목을 나누는 익명 공간",
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    // Keep the 2027 midnight-navy / warm-alabaster canvas edge-to-edge. The bottom
    // system area is matched separately through themeColor and the root safe-area background.
    statusBarStyle: "black-translucent",
    title: "언블라인드",
  },
  formatDetection: {
    telephone: false,
  },
  robots: {
    index: false,
    follow: false,
    noarchive: true,
    nosnippet: true,
  },
  icons: {
    icon: [
      { url: "/icons/favicon-16-v8.png", sizes: "16x16", type: "image/png" },
      { url: "/icons/favicon-32-v8.png", sizes: "32x32", type: "image/png" },
      { url: "/icons/icon-192-v8.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512-v8.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [
      { url: "/icons/apple-touch-icon-v8.png", sizes: "180x180", type: "image/png" },
    ],
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: "cover",
  colorScheme: "light dark",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#F6F5F1" },
    { media: "(prefers-color-scheme: dark)", color: "#081022" },
  ],
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ko">
      <head>
        <link rel="preconnect" href="https://cdn.jsdelivr.net" crossOrigin="anonymous" />
        <link
          rel="stylesheet"
          href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css"
        />
      </head>
      <body>
        <AppLaunchSplash />
        {children}
        <GlobalPraisePlayer />
        <PwaLifecycle />
        <ConnectionStatus />
        <WebVitalsReporter />
      </body>
    </html>
  );
}
