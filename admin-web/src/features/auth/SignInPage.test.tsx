/**
 * Component tests for SignInPage (FR-110, FR-111, CR-001).
 */

import { describe, it, expect, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { SignInPage } from "./SignInPage";
import { MockClock } from "@/core/clock";
import { createSessionStore } from "@/core/auth/sessionStore";
import { ApiClient } from "@/core/network/apiClient";
import type { FirebaseAuthAdapter } from "@/core/auth/firebaseAuth";

function makeAuth(
  overrides: Partial<FirebaseAuthAdapter> = {},
): FirebaseAuthAdapter {
  return {
    signInWithEmail: vi.fn().mockResolvedValue({ uid: "u1", idToken: "tok-1" }),
    startPhoneSignIn: vi.fn().mockResolvedValue({ challengeId: "c1" }),
    confirmCode: vi.fn().mockResolvedValue({ uid: "u1", idToken: "tok-2" }),
    sendPasswordReset: vi.fn().mockResolvedValue(undefined),
    getFreshIdToken: vi.fn().mockResolvedValue("tok-fresh"),
    getAuthTime: vi.fn().mockResolvedValue(1000),
    currentUid: vi.fn().mockReturnValue("u1"),
    lastSignInMethod: vi.fn().mockReturnValue("password"),
    reauthenticate: vi.fn(),
    signOut: vi.fn().mockResolvedValue(undefined),
    ...overrides,
  };
}

describe("SignInPage (FR-110, FR-111, CR-001)", () => {
  it("FR-110 completes phone OTP sign-in and exchanges the identity with the API", async () => {
    const user = userEvent.setup();
    const clock = new MockClock(new Date("2026-12-16T10:00:00.000Z"));
    const exchangeResponse = {
      staff: {
        id: "staff-1",
        displayName: "Test Staff",
        isSuperAdmin: false,
        isOwner: false,
      },
      csrfToken: "csrf-test",
      expiresAt: "2026-12-16T18:00:00.000Z",
    };
    const fetchSpy = vi
      .fn<typeof fetch>()
      .mockResolvedValue(
        new Response(JSON.stringify(exchangeResponse), { status: 200 }),
      );
    const store = createSessionStore(async () => null);
    const api = new ApiClient(store, fetchSpy);
    const auth = makeAuth();
    render(
      <MemoryRouter initialEntries={["/sign-in"]}>
        <SignInPage auth={auth} api={api} session={store} clock={clock} />
      </MemoryRouter>,
    );
    await user.click(screen.getByRole("tab", { name: /Phone OTP/i }));
    await user.type(screen.getByLabelText(/Phone number/i), "+910000000001");
    await user.click(screen.getByRole("button", { name: /Send OTP/i }));
    await user.type(await screen.findByLabelText(/6-digit OTP/i), "123456");
    await user.click(screen.getByRole("button", { name: /Verify & Sign in/i }));
    await waitFor(() =>
      expect(auth.confirmCode).toHaveBeenCalledWith(
        { challengeId: "c1" },
        "123456",
      ),
    );
    expect(fetchSpy).toHaveBeenCalledWith(
      "/v1/admin/auth/sessions",
      expect.objectContaining({ method: "POST" }),
    );
  });

  it("FR-110 signs in with email/password and displays Retry-After countdown on 429 RATE_LIMITED", async () => {
    const user = userEvent.setup();
    const clock = new MockClock(new Date("2026-12-16T10:00:00.000Z"));
    const fetchSpy = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(
        JSON.stringify({ error: { code: "RATE_LIMITED", message: "blocked" } }),
        {
          status: 429,
          headers: {
            "Content-Type": "application/json",
            "Retry-After": "102",
          },
        },
      ),
    );
    const store = createSessionStore(async () => null);
    const api = new ApiClient(store, fetchSpy);
    const auth = makeAuth();

    render(
      <MemoryRouter initialEntries={["/sign-in"]}>
        <SignInPage auth={auth} api={api} session={store} clock={clock} />
      </MemoryRouter>,
    );

    await user.type(screen.getByLabelText(/Work email/i), "ananya@yoga.in");
    await user.type(screen.getByLabelText(/^Password$/i), "pass1234");
    await user.click(screen.getByRole("button", { name: /^Sign in$/i }));

    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent(/01:42/),
    );
  });

  it("CR-001 shows neutral confirmation on password reset regardless of account existence", async () => {
    const user = userEvent.setup();
    const clock = new MockClock(new Date("2026-12-16T10:00:00.000Z"));
    const store = createSessionStore(async () => null);
    const api = new ApiClient(store, vi.fn());
    const auth = makeAuth({
      sendPasswordReset: vi
        .fn()
        .mockRejectedValue(new Error("auth/user-not-found")),
    });

    render(
      <MemoryRouter initialEntries={["/sign-in"]}>
        <SignInPage auth={auth} api={api} session={store} clock={clock} />
      </MemoryRouter>,
    );

    await user.click(screen.getByRole("button", { name: /Forgot password/i }));
    await user.type(screen.getByLabelText(/Work email/i), "nobody@yoga.in");
    await user.click(screen.getByRole("button", { name: /Send reset link/i }));

    await waitFor(() =>
      expect(
        screen.getByText(/If a staff account exists for that email/i),
      ).toBeInTheDocument(),
    );
  });

  it("FR-111 supports switching to Phone OTP tab", async () => {
    const user = userEvent.setup();
    const clock = new MockClock(new Date("2026-12-16T10:00:00.000Z"));
    const store = createSessionStore(async () => null);
    const api = new ApiClient(store, vi.fn());
    const auth = makeAuth();

    render(
      <MemoryRouter initialEntries={["/sign-in"]}>
        <SignInPage auth={auth} api={api} session={store} clock={clock} />
      </MemoryRouter>,
    );

    await user.click(screen.getByRole("tab", { name: /Phone OTP/i }));
    expect(screen.getByLabelText(/Phone number/i)).toBeInTheDocument();
  });

  it("FR-110 validates email, phone and OTP inputs before contacting Firebase", async () => {
    const user = userEvent.setup();
    const auth = makeAuth();
    const api = new ApiClient(
      createSessionStore(async () => null),
      vi.fn(),
    );
    render(
      <MemoryRouter initialEntries={["/sign-in"]}>
        <SignInPage
          auth={auth}
          api={api}
          session={createSessionStore(async () => null)}
          clock={new MockClock(new Date("2026-12-16T10:00:00.000Z"))}
        />
      </MemoryRouter>,
    );
    await user.click(screen.getByRole("button", { name: /^Sign in$/i }));
    expect(screen.getByRole("alert")).toHaveTextContent(/Enter both/i);
    await user.click(screen.getByRole("tab", { name: /Phone OTP/i }));
    await user.click(screen.getByRole("button", { name: /Send OTP/i }));
    expect(screen.getByRole("alert")).toHaveTextContent(/valid phone/i);
    await user.type(screen.getByLabelText(/Phone number/i), "+910000000001");
    await user.click(screen.getByRole("button", { name: /Send OTP/i }));
    const otp = await screen.findByLabelText(/6-digit OTP/i);
    await user.type(otp, "12");
    await user.click(screen.getByRole("button", { name: /Verify & Sign in/i }));
    expect(screen.getByRole("alert")).toHaveTextContent(/6-digit/i);
    expect(auth.confirmCode).not.toHaveBeenCalled();
  });
});
