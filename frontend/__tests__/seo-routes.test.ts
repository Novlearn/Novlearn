import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { middleware } from "../middleware";
import robots from "../app/robots";
import sitemap from "../app/sitemap";

afterEach(() => vi.unstubAllEnvs());

describe("SEO routes", () => {
  it("publishes crawlable production pages and the canonical sitemap", () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://novlearn.fr");

    expect(robots()).toEqual({
      rules: { userAgent: "*", allow: "/" },
      sitemap: "https://novlearn.fr/sitemap.xml",
    });
    expect(sitemap().map(({ url }) => url)).toEqual([
      "https://novlearn.fr/accueil",
      "https://novlearn.fr/cgu",
      "https://novlearn.fr/politique-confidentialite",
    ]);
  });

  it("keeps staging crawlable for its noindex directive and publishes no sitemap URLs", () => {
    vi.stubEnv("APP_ENV", "staging");
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://staging.novlearn.fr");

    expect(robots()).toEqual({ rules: { userAgent: "*", allow: "/" } });
    expect(sitemap()).toEqual([]);
  });

  it.each(["/robots.txt", "/sitemap.xml"])(
    "does not redirect %s to authentication",
    async (path) => {
      const response = await middleware(new NextRequest(`https://novlearn.fr${path}`));

      expect(response.status).toBe(200);
      expect(response.headers.get("location")).toBeNull();
    },
  );
});
