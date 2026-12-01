import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, expect, it, vi } from "vitest";
import { DuelAcceptedRedirect } from "../app/components/DuelAcceptedRedirect";

const mocks = vi.hoisted(() => {
  const channel = { on: vi.fn(), subscribe: vi.fn() };
  channel.on.mockReturnValue(channel);
  channel.subscribe.mockReturnValue(channel);
  return { channel, router: { push: vi.fn() }, getActiveDuels: vi.fn(), removeChannel: vi.fn() };
});

vi.mock("next/navigation", () => ({
  usePathname: () => "/duel",
  useRouter: () => mocks.router,
}));
vi.mock("../app/contexts/AuthContext", () => ({
  useAuth: () => ({ user: { id: "fixture-player" } }),
}));
vi.mock("../app/lib/api", () => ({
  duelsApi: { getActiveDuels: mocks.getActiveDuels },
}));
vi.mock("../app/lib/supabase", () => ({
  supabase: { channel: () => mocks.channel, removeChannel: mocks.removeChannel },
}));

let view: ReactTestRenderer;
afterEach(() => {
  act(() => view?.unmount());
  vi.useRealTimers();
});

it("redirects once via the lobby poll without a Realtime event", async () => {
  vi.useFakeTimers();
  mocks.getActiveDuels.mockResolvedValue({ duels: [{ id: 21 }] });
  act(() => {
    view = create(<DuelAcceptedRedirect />);
  });

  await act(async () => { await vi.advanceTimersByTimeAsync(11999); });
  expect(mocks.router.push).not.toHaveBeenCalled();
  await act(async () => { await vi.advanceTimersByTimeAsync(1); });
  expect(mocks.router.push).toHaveBeenCalledWith("/duel/active/21");
  await act(async () => { await vi.advanceTimersByTimeAsync(12000); });
  expect(mocks.router.push).toHaveBeenCalledTimes(1);
});
