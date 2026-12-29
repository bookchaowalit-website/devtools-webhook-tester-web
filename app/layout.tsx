import type { Metadata } from "next";
import { display, sans, mono, preloadFonts } from "./fonts";
import "./globals.css";
import { socialCard } from "../lib/social-card";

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
  preloadFonts(display, sans, mono);
  return (
    <html lang="en" className={`${display.variable} ${sans.variable} ${mono.variable}`}>
      <body>{children}</body>
    </html>
  );
}
