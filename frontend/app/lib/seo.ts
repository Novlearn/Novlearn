export const PRODUCTION_ORIGIN = "https://novlearn.fr";

export function isStagingEnvironment(): boolean {
  if (process.env.APP_ENV === "staging") return true;

  try {
    return new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "").hostname === "staging.novlearn.fr";
  } catch {
    return false;
  }
}
