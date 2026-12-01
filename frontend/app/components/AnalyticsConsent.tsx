"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useAuth } from "../contexts/AuthContext";
import {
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
      if (event.key === null || event.key === "novlearn-analytics-v1") {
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
    <aside aria-label="Mesure d’audience" className="fixed bottom-20 right-4 z-40 md:bottom-4">
      {open ? (
        <div className="w-[min(22rem,calc(100vw-2rem))] rounded-xl border border-app-border bg-app-surface p-4 text-content-main shadow-lg">
          <p>Autorises-tu Novlearn à mesurer l’utilisation des parcours avec PostHog ?</p>
          <Link className="text-sm underline" href="/politique-confidentialite">Politique de confidentialité</Link>
          <div className="mt-3 flex gap-2">
            <button type="button" className="rounded border border-app-border px-3 py-2" onClick={() => choose(false)}>Refuser</button>
            <button type="button" className="rounded border border-app-border px-3 py-2" onClick={() => choose(true)}>Accepter</button>
          </div>
        </div>
      ) : (
        <button type="button" className="rounded border border-app-border bg-app-surface px-2 py-1 text-xs" onClick={() => setOpen(true)}>
          Préférences de mesure d’audience
        </button>
      )}
    </aside>
  );
}
