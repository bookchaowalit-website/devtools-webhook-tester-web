import type { Metadata } from "next";
import { Barlow, Barlow_Condensed, Courier_Prime } from "next/font/google";
import "./globals.css";
import { socialCard } from "../lib/social-card";

// Post office type: Barlow Condensed for headings and stamps, Barlow for reading, Courier Prime (a typewriter mono)
// for addresses, postmarks and payloads. The variables sit on <html>: the App shell tokens live on :root and read
// them from there (see globals.css).
const display = Barlow_Condensed({ variable: "--font-wh-display", subsets: ["latin"], weight: ["600", "700"] });
const sans = Barlow({ variable: "--font-wh-sans", subsets: ["latin"], weight: ["400", "500", "600"] });
const mono = Courier_Prime({ variable: "--font-wh-mono", subsets: ["latin"], weight: ["400", "700"] });

const description = "Create a temporary webhook capture address and inspect incoming request headers and bodies.";

const SOCIAL_CARD = socialCard("https://webhook-tester.bookchaowalit.com");

export const metadata: Metadata = {
  title: "Webhook tester | Bookchaowalit",
  description,
  authors: [{ name: "Bookchaowalit", url: "https://bookchaowalit.com" }],
  creator: "Bookchaowalit",
  metadataBase: new URL("https://webhook-tester.bookchaowalit.com"),
  alternates: { canonical: "/" },
  openGraph: { type: "website", title: "Webhook tester | Bookchaowalit", description, siteName: "Bookchaowalit", url: "/", ...SOCIAL_CARD.openGraph },
  twitter: SOCIAL_CARD.twitter,
  robots: { index: true, follow: true },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${display.variable} ${sans.variable} ${mono.variable}`}>
      <body>{children}</body>
    </html>
  );
}
