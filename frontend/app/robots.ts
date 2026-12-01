import type { MetadataRoute } from "next";
import { isStagingEnvironment, PRODUCTION_ORIGIN } from "./lib/seo";

export default function robots(): MetadataRoute.Robots {
  const rules: MetadataRoute.Robots["rules"] = {
    userAgent: "*",
    allow: "/",
  };

  if (isStagingEnvironment()) return { rules };

  return {
    rules,
    sitemap: `${PRODUCTION_ORIGIN}/sitemap.xml`,
  };
}
