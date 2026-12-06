import { afterEach, beforeEach, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ getSession: vi.fn() }));
vi.mock("../app/lib/supabase", () => ({ supabase: { auth: { getSession: state.getSession } } }));

import { ExerciseRequestError, exerciseOperation } from "../app/lib/engine/learnerClient";

beforeEach(() => {
  state.getSession.mockResolvedValue({ data: { session: null } });
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  state.getSession.mockReset();
});

it("turns an HTML gateway error into the stable exercise-service error", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("Bad Gateway", {
    status: 502,
    headers: { "content-type": "text/html" },
  })));

  await expect(exerciseOperation({ action: "open", exerciseId: "18" }))
    .rejects.toMatchObject({ status: 502, message: expect.stringContaining("service d’exercices") });
});

it("turns a network failure into the stable exercise-service error", async () => {
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));

  await expect(exerciseOperation({ action: "open", exerciseId: "18" }))
    .rejects.toMatchObject({ status: 503, message: expect.stringContaining("service d’exercices") });
});

it("rejects a successful response that does not contain a renderable Engine session", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ kind: "engine", session: {} })));

  await expect(exerciseOperation({ action: "open", exerciseId: "18" }))
    .rejects.toBeInstanceOf(ExerciseRequestError);
});

it("preserves the server's actionable saturation code", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json(
    { code: "service-saturated" },
    { status: 429 },
  )));

  await expect(exerciseOperation({ action: "open", exerciseId: "18" }))
    .rejects.toMatchObject({ status: 429, code: "service-saturated" });
});
