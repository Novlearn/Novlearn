import type { PostHog } from "posthog-js";

export const ANALYTICS_PREFERENCE_KEY = "novlearn-analytics-v1";
const token = process.env.NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN;
let client: PostHog | undefined;
let identity: string | undefined;
let generation = 0;

export function analyticsEnabled() {
  return Boolean(token && typeof window !== "undefined" &&
    window.location.origin === "https://novlearn.fr");
}

export function analyticsPreference() {
  try {
    return window.localStorage.getItem(ANALYTICS_PREFERENCE_KEY);
  } catch {
    return null;
  }
}

export function resetAnalyticsIdentity() {
  generation++;
  client?.reset();
  identity = undefined;
}

export function setAnalyticsPreference(allowed: boolean) {
  if (!allowed) {
    client?.opt_out_capturing();
    resetAnalyticsIdentity();
  }
  try {
    window.localStorage.setItem(ANALYTICS_PREFERENCE_KEY, allowed ? "yes" : "no");
    if (allowed) client?.opt_in_capturing({ captureEventName: false });
  } catch {
    // Storage may be unavailable; in that case tracking stays disabled.
  }
}

type AnalyticsEvent =
  | { name: "signup_completed" }
  | { name: "training_started" }
  | { name: "training_exercise_graded"; correct: boolean };

export async function track(event: AnalyticsEvent, userId?: string) {
  if (!token || !analyticsEnabled() || analyticsPreference() !== "yes") return;
  const activeGeneration = generation;
  try {
    const { default: posthog } = await import("posthog-js");
    if (generation !== activeGeneration || analyticsPreference() !== "yes") return;
    if (!client) {
      client = posthog.init(token, {
        api_host: "https://eu.i.posthog.com",
        persistence: "memory",
        disable_cookie: true,
        opt_out_capturing_persistence_type: "localStorage",
        request_batching: false,
        autocapture: false,
        capture_pageview: false,
        capture_pageleave: false,
        capture_exceptions: false,
        disable_session_recording: true,
        disable_surveys: true,
        advanced_disable_flags: true,
        advanced_disable_decide: true,
        disable_external_dependency_loading: true,
        ip: false,
        before_send: (payload) => {
          if (!payload || analyticsPreference() !== "yes") return null;
          if (!["$identify", "signup_completed", "training_started", "training_exercise_graded"].includes(payload.event)) return null;
          const { distinct_id, $anon_distinct_id, correct } = payload.properties ?? {};
          return {
            ...payload,
            properties: { distinct_id, $anon_distinct_id, correct, $geoip_disable: true },
          };
        },
      });
    }
    if (identity && identity !== userId) resetAnalyticsIdentity();
    if (userId && identity !== userId) {
      client?.identify(userId);
      identity = userId;
    }
    client?.capture(event.name, "correct" in event ? { correct: event.correct } : {});
  } catch {
    // Analytics must not interrupt the product flow.
  }
}
