import { preload } from "react-dom";
import "./fonts.css";

// The font files are in public/fonts, their CSS in fonts.css. The classes set the --font-* variables.
// Post office type: Barlow Condensed for headings and stamps, Barlow for reading, Courier Prime (a typewriter mono)
// for addresses, postmarks and payloads. The variables sit on <html>: the App shell tokens live on :root and read
// them from there (see globals.css).
export const display = {
  variable: "ff-wh-display",
  preload: [
    "/fonts/barlow-condensed-600-latin.5bc49d41.woff2",
    "/fonts/barlow-condensed-700-latin.e3e520cb.woff2",
  ],
};

export const sans = {
  variable: "ff-wh-sans",
  preload: [
    "/fonts/barlow-600-latin.488b5809.woff2",
    "/fonts/barlow-500-latin.80e7dc56.woff2",
    "/fonts/barlow-400-latin.7a686e76.woff2",
  ],
};

export const mono = {
  variable: "ff-wh-mono",
  preload: [
    "/fonts/courier-prime-700-latin.06622415.woff2",
    "/fonts/courier-prime-400-latin.21bf7ff8.woff2",
  ],
};

/** Asks for the main files before the CSS is read. Call it in the layout with the fonts the page uses. */
export function preloadFonts(...fonts: { readonly preload: readonly string[] }[]) {
  for (const href of fonts.flatMap((font) => font.preload)) {
    preload(href, { as: "font", type: "font/woff2", crossOrigin: "anonymous" });
  }
}
