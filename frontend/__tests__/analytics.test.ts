import { afterEach, expect, it, vi } from "vitest";

const sdk = vi.hoisted(() => ({
  init: vi.fn(),
  capture: vi.fn(),
  identify: vi.fn(),
  reset: vi.fn(),
  opt_out_capturing: vi.fn(),
}));

vi.mock("posthog-js", () => ({ default: sdk }));

async function loadAnalytics(origin: string, preference: string | null) {
  vi.resetModules();
  vi.stubEnv("NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN", "test-token");
  vi.stubGlobal("window", {
    location: { origin },
    localStorage: {
      getItem: () => preference,
      setItem: (_key: string, value: string) => { preference = value; },
    },
  });
  sdk.init.mockReturnValue(sdk);
  return import("../app/lib/analytics");
}

afterEach(() => {
  vi.clearAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it.each([
  ["https://staging.novlearn.fr", "yes"],
  ["https://novlearn.fr", null],
  ["https://novlearn.fr", "no"],
])("does not initialize at %s with consent %s", async (origin, preference) => {
  const { track } = await loadAnalytics(origin, preference);
  await track({ name: "training_started" }, "test-user");
  expect(sdk.init).not.toHaveBeenCalled();
});

it("limits payload fields and stops capturing on withdrawal", async () => {
  const { track, setAnalyticsPreference } = await loadAnalytics("https://novlearn.fr", "yes");
  await track({ name: "training_exercise_graded", correct: true }, "test-user");
  expect(sdk.capture).toHaveBeenCalledWith("training_exercise_graded", { correct: true });
  const sanitize = sdk.init.mock.calls[0][1].before_send;
  const event = { event: "training_exercise_graded", properties: {
    distinct_id: "test-user", correct: true, $current_url: "private-url", answer: "private-answer",
  } };
  expect(sanitize(event).properties).not.toHaveProperty("$current_url");
  expect(sanitize(event).properties).not.toHaveProperty("answer");
  setAnalyticsPreference(false);
  await track({ name: "training_started" }, "test-user");
  expect(sanitize(event)).toBeNull();
  expect(sdk.capture).toHaveBeenCalledTimes(1);
});
