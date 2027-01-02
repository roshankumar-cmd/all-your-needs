import type { Metadata, Viewport } from "next";
import { IBM_Plex_Mono, IBM_Plex_Sans, Newsreader } from "next/font/google";
import { Analytics } from "@vercel/analytics/next";
import { SpeedInsights } from "@vercel/speed-insights/next";
import { AmbientBackdrop } from "@/components/ui/ambient-backdrop";
import { NavigationProgress } from "@/components/ui/navigation-progress";
import { PwaRegister } from "@/components/ui/pwa-register";
import { SplashScreen } from "@/components/ui/splash-screen";
import "./globals.css";

const newsreader = Newsreader({
  subsets: ["latin"],
  weight: ["400", "600"],
  variable: "--font-newsreader",
  display: "swap",
});

const ibmPlexSans = IBM_Plex_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-ibm-plex-sans",
  display: "swap",
});

const ibmPlexMono = IBM_Plex_Mono({
  subsets: ["latin"],
  weight: ["400", "500"],
  variable: "--font-ibm-plex-mono",
  display: "swap",
});

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || "https://allyourneeds.site";

function getSafeMetadataBase(rawUrl: string): URL {
  try {
    return new URL(rawUrl);
  } catch {
    return new URL("https://allyourneeds.site");
  }
}

export const metadata: Metadata = {
  metadataBase: getSafeMetadataBase(SITE_URL),
  title: "All Your Needs — Academic Hub",
  description:
    "Daily class overviews, notes, homework, assignments, syllabus progress, professor-marked questions, exam schedules, opportunities, and announcements for CSE, IT, ECE, and MECH.",
  openGraph: {
    title: "All Your Needs — Academic Hub",
    description:
      "Daily class overviews, notes, homework, assignments, syllabus progress, important questions, exams, opportunities, and announcements.",
    url: SITE_URL,
    siteName: "All Your Needs",
    type: "website",
    images: [
      {
        url: "/og-image.png",
        width: 1200,
        height: 630,
        alt: "All Your Needs — Academic Hub",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "All Your Needs — Academic Hub",
    description:
      "Daily class overviews, notes, homework, assignments, syllabus progress, exams, opportunities, and announcements.",
    images: ["/og-image.png"],
  },
  appleWebApp: {
    capable: true,
    title: "All Your Needs",
    statusBarStyle: "default",
  },
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "16x16 32x32", type: "image/x-icon" },
      { url: "/icon.svg?v=2", type: "image/svg+xml" },
      { url: "/icon-192.png?v=2", sizes: "192x192", type: "image/png" },
    ],
    apple: [{ url: "/apple-touch-icon.png?v=2", sizes: "180x180", type: "image/png" }],
  },
};

export const viewport: Viewport = {
  colorScheme: "light dark",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f4efe6" },
    { media: "(prefers-color-scheme: dark)", color: "#13110e" },
  ],
};

// Critical pre-CSS background rules to prevent Chrome's default white canvas flash in dark mode
const criticalThemeCss = `html{background-color:#f4efe6;color-scheme:light dark}@media(prefers-color-scheme:dark){html:not([data-theme="light"]){background-color:#13110e}}html[data-theme="dark"]{background-color:#13110e;color-scheme:dark}html[data-theme="light"]{background-color:#f4efe6;color-scheme:light}`;

// Minimal FOUC-prevention inline script: sets data-theme (and one-time data-splash) on <html> before first paint
const themeInitScript = `try{var s=localStorage.getItem("color-scheme");var r=document.documentElement;if(s==="light"||s==="dark"){r.dataset.theme=s;}else{delete r.dataset.theme;}var p=location.pathname,q=location.search;if(!window.matchMedia("(prefers-reduced-motion: reduce)").matches&&p.indexOf("/admin")!==0&&q.indexOf("item=")===-1&&sessionStorage.getItem("ayn:splash-seen")!=="1"){r.dataset.splash="1";window.__aynSplash=1;window.__aynSplashAt=Date.now();setTimeout(function(){if(window.__aynSplash===1){window.__aynSplash=0;delete r.dataset.splash;}},2400);}if(typeof MutationObserver!=="undefined"&&(s==="light"||s==="dark"||window.__aynSplash===1)){var o=new MutationObserver(function(){try{var c=localStorage.getItem("color-scheme");if((c==="light"||c==="dark")&&r.dataset.theme!==c){r.dataset.theme=c;}if(window.__aynSplash===1&&r.dataset.splash!=="1"){r.dataset.splash="1";}}catch(e){}});o.observe(r,{attributes:true,attributeFilter:["data-theme","data-splash"]});setTimeout(function(){o.disconnect();},4000);}}catch(e){}`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${newsreader.variable} ${ibmPlexSans.variable} ${ibmPlexMono.variable}`}
      suppressHydrationWarning
    >
      <head>
        <style dangerouslySetInnerHTML={{ __html: criticalThemeCss }} />
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body className="min-h-screen antialiased">
        <SplashScreen />
        <AmbientBackdrop />
        <NavigationProgress />
        <PwaRegister />
        {children}
        <Analytics />
        <SpeedInsights />
      </body>
    </html>
  );
}
