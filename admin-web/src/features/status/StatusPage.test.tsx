/**
 * Component tests for public System Status page (SRS §5).
 */

import { describe, it, expect, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { StatusPage } from "./StatusPage";
import { MockClock } from "@/core/clock";
import { createSessionStore } from "@/core/auth/sessionStore";
import { ApiClient } from "@/core/network/apiClient";

describe("StatusPage (SRS §5)", () => {
  it("renders operational status and serverTime in IST", async () => {
    const clock = new MockClock(new Date("2026-12-16T10:30:00.000Z"));
    const fetchSpy = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            status: "ok",
            serverTime: "2026-12-16T10:30:00.000Z",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ status: "ok", checks: { mongo: "up" } }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      );

    const store = createSessionStore(async () => null);
    const api = new ApiClient(store, fetchSpy);

    render(
      <MemoryRouter>
        <StatusPage api={api} clock={clock} />
      </MemoryRouter>,
    );

    await waitFor(() =>
      expect(
        screen.getByText(/All core systems operational/i),
      ).toBeInTheDocument(),
    );
    expect(
      screen.getAllByText(/16 Dec 2026, 16:00 IST/i).length,
    ).toBeGreaterThan(0);
  });

  it("renders retryable ErrorState when backend is unreachable", async () => {
    const clock = new MockClock(new Date("2026-12-16T10:30:00.000Z"));
    const fetchSpy = vi
      .fn<typeof fetch>()
      .mockRejectedValue(new Error("offline"));
    const store = createSessionStore(async () => null);
    const api = new ApiClient(store, fetchSpy);

    render(
      <MemoryRouter>
        <StatusPage api={api} clock={clock} />
      </MemoryRouter>,
    );

    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent(/cannot be reached/i),
    );
    expect(
      screen.getByRole("button", { name: /Try again/i }),
    ).toBeInTheDocument();
  });

  it("refreshes successfully when readiness is temporarily unavailable", async () => {
    const user = userEvent.setup();
    const fetchSpy = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            status: "ok",
            serverTime: "2026-12-16T10:30:00.000Z",
          }),
          { status: 200 },
        ),
      )
      .mockRejectedValueOnce(new Error("ready unavailable"))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            status: "ok",
            serverTime: "2026-12-16T10:31:00.000Z",
          }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ status: "ok", checks: { mongo: "up" } }),
          { status: 200 },
        ),
      );
    const api = new ApiClient(
      createSessionStore(async () => null),
      fetchSpy,
    );
    render(
      <MemoryRouter>
        <StatusPage
          api={api}
          clock={new MockClock(new Date("2026-12-16T10:30:00.000Z"))}
        />
      </MemoryRouter>,
    );
    await waitFor(() =>
      expect(
        screen.getByText(/All core systems operational/i),
      ).toBeInTheDocument(),
    );
    expect(screen.getByText(/Status unavailable/i)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Refresh" }));
    await waitFor(() => expect(fetchSpy).toHaveBeenCalledTimes(4));
  });
});
