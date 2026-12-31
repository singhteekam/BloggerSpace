import { NavProgress } from "@/components/layout/nav-progress";
import { OfflineNotice } from "@/components/layout/offline-notice";
import type { Metadata, Viewport } from "next";
import { Geist_Mono, Instrument_Sans, Newsreader } from "next/font/google";
import { Analytics } from "@vercel/analytics/next";
import { SpeedInsights } from "@vercel/speed-insights/next";
import { Providers } from "@/components/providers";
import { Navbar } from "@/components/layout/navbar";
import { Footer } from "@/components/layout/footer";
import { SiteChrome } from "@/components/layout/site-chrome";
import { ReadingProgress } from "@/components/layout/reading-progress";
import { ChatWidget } from "@/components/chat/chat-widget";
import { TrackPageView } from "@/components/analytics/track-pageview";
import { PushListener } from "@/components/notifications/push-listener";
import { siteConfig } from "@/lib/constants/site";
import { developer } from "@/lib/constants/developer";
import { websiteJsonLd, organizationJsonLd, personJsonLd } from "@/lib/utils/json-ld";
import { ADSENSE_CLIENT_ID } from "@/lib/constants/adsense";
import "./globals.css";

const uiFont = Instrument_Sans({
  variable: "--font-ui",
  subsets: ["latin"],
  display: "swap",
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
  display: "swap",
  // Only code blocks use it: fetched when a page really shows code, not on every first visit.
  preload: false,
});

// Headlines and the text of every blog.
const textFont = Newsreader({
  variable: "--font-text",
  subsets: ["latin"],
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL(siteConfig.url),
  title: {
    default: `${siteConfig.name} — ${siteConfig.tagline}`,
    template: `%s · ${siteConfig.name}`,
  },
  description: siteConfig.description,
  other: {
    // Ownership tag only: it shows no ads. The ad script itself is loaded per page
    // by <AdSenseScript />, never from this layout.
    "google-adsense-account": ADSENSE_CLIENT_ID,
  },
  authors: [developer ? { name: developer.name, url: developer.url } : { name: siteConfig.name, url: siteConfig.url }],
  creator: developer?.name ?? siteConfig.name,
  publisher: siteConfig.name,
  applicationName: siteConfig.name,
  // No default canonical: every indexable page sets its own. A default of "/" here
  // told search engines that any page without one was a copy of the homepage.
  icons: {
    icon: [{ url: "/brand/logo128x128.png?v=3", type: "image/png", sizes: "128x128" }],
    shortcut: "/brand/logo128x128.png?v=3",
    apple: { url: "/brand/logo128x128.png?v=3", sizes: "128x128" },
  },
  // Note: og:image / twitter:image are supplied by the generated 1200×630 card
  // in app/opengraph-image.tsx (and per-blog cards), so no static image here.
  openGraph: {
    type: "website",
    locale: siteConfig.locale,
    // No `url` here on purpose — each page sets its own og:url/canonical via
    // pageMetadata(), so a shared sub-page never inherits and impersonates "/".
    title: `${siteConfig.name} — ${siteConfig.tagline}`,
    description: siteConfig.description,
    siteName: siteConfig.fullName,
  },
  twitter: {
    card: "summary_large_image",
    title: `${siteConfig.name} — ${siteConfig.tagline}`,
    description: siteConfig.description,
    ...(developer ? { creator: "@" + developer.name.replace(/\s+/g, "") } : {}),
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-image-preview": "large",
      "max-snippet": -1,
      "max-video-preview": -1,
    },
  },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#0d1515" },
  ],
  width: "device-width",
  initialScale: 1,
  // Android: the page gets shorter with the keyboard, so sticky toolbars and the caret stay visible.
  interactiveWidget: "resizes-content",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${uiFont.variable} ${geistMono.variable} ${textFont.variable} h-full antialiased`}
    >
      <body className="min-h-full bg-background font-sans text-foreground">
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(websiteJsonLd()) }}
        />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(organizationJsonLd()) }}
        />
        {developer && (
          <script
            type="application/ld+json"
            dangerouslySetInnerHTML={{ __html: JSON.stringify(personJsonLd()) }}
          />
        )}
        <Providers>
          <NavProgress />
          <OfflineNotice />
          <TrackPageView />
          <PushListener />
          <SiteChrome><ReadingProgress /></SiteChrome>
          <SiteChrome><Navbar /></SiteChrome>
          {children}
          <SiteChrome>
            <Footer />
            <ChatWidget />
          </SiteChrome>
        </Providers>
        {/* These endpoints only exist on Vercel; elsewhere they are failed requests. */}
        {process.env.VERCEL && (
          <>
            <Analytics />
            <SpeedInsights />
          </>
        )}
      </body>
    </html>
  );
}
