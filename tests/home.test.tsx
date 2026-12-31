import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import Home from "@/app/page";
import nextConfig from "@/next.config";
import robots from "@/app/robots";
import sitemap from "@/app/sitemap";



describe("home page", () => {
  it("renders the capture desk with its memory and redaction notice before a hook id exists", () => {
    const html = renderToString(<Home />);
    expect(html).toContain("See what arrives before you trust the payload.");
    expect(html).toContain("Creating your address…");
    expect(html).toContain("a queue can be dropped after an hour without a capture or read");
    expect(html).toMatch(/known sender IP headers are\s+dropped/);
    expect(html).toContain("Bodies are not searched for secrets.");
    expect(html).toContain("Nothing captured yet");
    expect(html).toContain("Sample request, not a capture");
    expect(html).toContain('href="https://bookchaowalit.com/"');
  });
});

describe("site config", () => {
  it("sends the retired /more-projects page to the portfolio hub for good", async () => {
    expect(await nextConfig.redirects!()).toContainEqual({ source: "/more-projects", destination: "https://bookchaowalit.com/", permanent: true });
  });

  it("lists the page on its own domain and keeps crawlers off the capture API", () => {
    expect(sitemap()[0].url).toBe("https://webhook-tester.bookchaowalit.com/");
    // The first rule is the AI training opt-out (tested below); the site's own rule follows it.
    expect(robots()).toMatchObject({ sitemap: "https://webhook-tester.bookchaowalit.com/sitemap.xml", rules: [expect.anything(), { disallow: "/api/" }] });
  });
});

describe("AI training opt-out (ai-training-opt-out)", () => {
  it("puts the training-crawler rule first and leaves search engines and AI assistants out of it", async () => {
    const { default: robotsRoute } = await import("@/app/robots");
    const result = robotsRoute();
    const first = (result.rules as { userAgent?: string | string[]; disallow?: string | string[] }[])[0];
    expect(first.disallow).toBe("/");
    expect(first.userAgent).toEqual(expect.arrayContaining(["GPTBot", "CCBot", "Google-Extended", "Applebot-Extended"]));
    for (const bot of ["Googlebot", "Bingbot", "Applebot", "ChatGPT-User", "OAI-SearchBot", "Claude-User"]) {
      expect(first.userAgent).not.toContain(bot);
    }
  });
});
