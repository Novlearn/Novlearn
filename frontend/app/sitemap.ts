import type { MetadataRoute } from "next";
import { isStagingEnvironment, PRODUCTION_ORIGIN } from "./lib/seo";

export default function sitemap(): MetadataRoute.Sitemap {
  if (isStagingEnvironment()) return [];

  return ["/accueil", "/cgu", "/politique-confidentialite"].map((path) => ({
    url: `${PRODUCTION_ORIGIN}${path}`,
  }));
}
