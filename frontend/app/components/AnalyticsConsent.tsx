"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useAuth } from "../contexts/AuthContext";
import {
  ANALYTICS_PREFERENCE_KEY,
  analyticsEnabled,
  analyticsPreference,
  resetAnalyticsIdentity,
  setAnalyticsPreference,
} from "../lib/analytics";

export default function AnalyticsConsent() {
  const [available, setAvailable] = useState(false);
  const [open, setOpen] = useState(false);
  const { user } = useAuth();

  useEffect(() => {
    setAvailable(analyticsEnabled());
    setOpen(analyticsPreference() === null);
  }, []);

  const userId = user?.id;
  useEffect(() => {
    if (userId) return resetAnalyticsIdentity;
  }, [userId]);

  useEffect(() => {
    function syncPreference(event: StorageEvent) {
      if (event.key === null || event.key === ANALYTICS_PREFERENCE_KEY) {
        const preference = analyticsPreference();
        if (preference !== "yes") resetAnalyticsIdentity();
        setOpen(preference === null);
      }
    }
    window.addEventListener("storage", syncPreference);
    return () => window.removeEventListener("storage", syncPreference);
  }, []);

  if (!available) return null;

  function choose(allowed: boolean) {
    setAnalyticsPreference(allowed);
    setOpen(false);
  }

  return (
    <aside aria-label="Cookies et confidentialité" className="fixed bottom-20 right-4 z-40 md:bottom-4">
      {open ? (
        <div className="w-[min(22rem,calc(100vw-2rem))] rounded-xl border border-app-border bg-app-surface p-4 text-content-main shadow-lg">
          <h2 className="font-semibold">Cookies et confidentialité</h2>
          <p className="my-2 text-sm">
            Les cookies nécessaires à la connexion restent actifs. Avec ton accord,
            PostHog mesure l’utilisation de Novlearn, sans cookie publicitaire.
          </p>
          <Link className="text-sm underline" href="/politique-confidentialite">Politique de confidentialité</Link>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" className="rounded border border-app-border px-3 py-2" onClick={() => choose(false)}>Refuser la mesure</button>
            <button type="button" className="rounded border border-app-border px-3 py-2" onClick={() => choose(true)}>Accepter la mesure</button>
          </div>
        </div>
      ) : (
        <button type="button" className="rounded border border-app-border bg-app-surface px-2 py-1 text-xs" onClick={() => setOpen(true)}>
          Préférences de cookies
        </button>
      )}
    </aside>
  );
}
