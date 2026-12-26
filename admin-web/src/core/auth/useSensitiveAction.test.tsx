/**
 * Unit/component tests for useSensitiveAction & ConfirmIdentityDialog (FR-109, FR-115).
 */

import { describe, it, expect, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MockClock } from "@/core/clock";
import { SensitiveActionProvider } from "@/core/auth/useSensitiveAction";
import { useSensitiveAction } from "@/core/auth/sensitiveActionContext";
import type { FirebaseAuthAdapter } from "@/core/auth/firebaseAuth";

function TestHarness({
  onResult,
  actionSpy,
}: {
  onResult: (status: string) => void;
  actionSpy: (token: string) => Promise<string>;
}) {
  const { run, isPending } = useSensitiveAction();
  return (
    <button
      type="button"
      disabled={isPending}
      onClick={async () => {
        const res = await run(actionSpy);
        onResult(res.status);
      }}
    >
      Trigger Action
    </button>
  );
}

function makeFakeAuth(
  overrides: Partial<FirebaseAuthAdapter> = {},
): FirebaseAuthAdapter {
  return {
    signInWithEmail: vi.fn(),
    startPhoneSignIn: vi.fn(),
    confirmCode: vi.fn(),
    sendPasswordReset: vi.fn(),
    getFreshIdToken: vi.fn().mockResolvedValue("fresh-id-token"),
    getAuthTime: vi.fn().mockResolvedValue(1000),
    currentUid: vi.fn().mockReturnValue("uid-1"),
    lastSignInMethod: vi.fn().mockReturnValue("password"),
    reauthenticate: vi
      .fn()
      .mockResolvedValue({ uid: "uid-1", idToken: "reauth-tok" }),
    signOut: vi.fn(),
    ...overrides,
  };
}

describe("useSensitiveAction (FR-109, FR-115)", () => {
  it("FR-115 skips dialog when auth_time is 269 seconds old and opens dialog at 270 seconds", async () => {
    const user = userEvent.setup();
    const clock = new MockClock(new Date(1269 * 1000)); // 269s after authTime 1000
    const auth = makeFakeAuth();
    const actionSpy = vi.fn().mockResolvedValue("ok");
    const onResult = vi.fn();

    render(
      <SensitiveActionProvider clock={clock} auth={auth}>
        <TestHarness onResult={onResult} actionSpy={actionSpy} />
      </SensitiveActionProvider>,
    );

    await user.click(screen.getByRole("button", { name: "Trigger Action" }));
    await waitFor(() =>
      expect(actionSpy).toHaveBeenCalledWith("fresh-id-token"),
    );

    // Advance to exactly 270 seconds -> stale -> dialog must open
    clock.setNow(new Date(1270 * 1000));
    await user.click(screen.getByRole("button", { name: "Trigger Action" }));
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
    expect(screen.getByText(/Confirm it's you/i)).toBeInTheDocument();

    // Cancel sends no request
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(onResult).toHaveBeenLastCalledWith("cancelled"));
    expect(actionSpy).toHaveBeenCalledTimes(1);
  });

  it("FR-109 cancels if reauthenticated uid differs from current-tab uid", async () => {
    const user = userEvent.setup();
    const clock = new MockClock(new Date(2000 * 1000));
    const auth = makeFakeAuth({
      currentUid: vi.fn().mockReturnValue("uid-1"),
      reauthenticate: vi
        .fn()
        .mockResolvedValue({ uid: "uid-other", idToken: "other-tok" }),
    });
    const actionSpy = vi.fn().mockResolvedValue("ok");
    const onResult = vi.fn();

    render(
      <SensitiveActionProvider clock={clock} auth={auth}>
        <TestHarness onResult={onResult} actionSpy={actionSpy} />
      </SensitiveActionProvider>,
    );

    await user.click(screen.getByRole("button", { name: "Trigger Action" }));
    await screen.findByRole("dialog");

    await user.type(screen.getByLabelText(/Work email/i), "ananya@yoga.in");
    await user.type(screen.getByLabelText(/Current password/i), "secret123");
    await user.click(
      screen.getByRole("button", { name: /Verify & continue/i }),
    );

    await waitFor(() =>
      expect(
        screen.getByText(/Confirm with the signed-in account/i),
      ).toBeInTheDocument(),
    );
    expect(actionSpy).not.toHaveBeenCalled();
  });
});
